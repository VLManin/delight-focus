param(
  [string]$Photo = (Join-Path $PSScriptRoot '..\assets\img\projects\before\mechet-magas.jpg'),
  [string]$Saliency = (Join-Path $PSScriptRoot 'tryon-mechet-magas-saliency.png'),
  [string]$OutDir = (Join-Path $PSScriptRoot '..\assets\img\tryon')
)

# Builds assets for the "try-on" page (tryon.html) from the demo photo:
#   mechet-magas-evening.jpg - blue-hour (evening) grade of the photo;
#   mechet-magas-mask.png    - building silhouette mask (alpha), refined with
#                              a guided filter and cut at the plinth base line.
# The saliency source is a 320x320 U2-Net (u2netp) output for the photo.

Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies @('System.Drawing', 'System.Core') -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class TryonAssets {
  static byte[] GrayFromBitmap(Bitmap bmp, int w, int h) {
    var rect = new Rectangle(0, 0, w, h);
    var bd = bmp.LockBits(rect, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    byte[] b = new byte[bd.Stride * h];
    Marshal.Copy(bd.Scan0, b, 0, b.Length);
    bmp.UnlockBits(bd);
    byte[] g = new byte[w * h];
    for (int y = 0; y < h; y++) for (int x = 0; x < w; x++) g[y * w + x] = b[y * bd.Stride + x * 3 + 2];
    return g;
  }

  static double[] BoxFilter(double[] src, int w, int h, int r) {
    double[] integral = new double[(w + 1) * (h + 1)];
    for (int y = 0; y < h; y++) {
      double row = 0;
      for (int x = 0; x < w; x++) {
        row += src[y * w + x];
        integral[(y + 1) * (w + 1) + x + 1] = integral[y * (w + 1) + x + 1] + row;
      }
    }
    double[] dst = new double[w * h];
    for (int y = 0; y < h; y++) {
      int y0 = Math.Max(0, y - r), y1 = Math.Min(h - 1, y + r);
      for (int x = 0; x < w; x++) {
        int x0 = Math.Max(0, x - r), x1 = Math.Min(w - 1, x + r);
        double s = integral[(y1 + 1) * (w + 1) + x1 + 1] - integral[y0 * (w + 1) + x1 + 1] - integral[(y1 + 1) * (w + 1) + x0] + integral[y0 * (w + 1) + x0];
        dst[y * w + x] = s / ((x1 - x0 + 1) * (y1 - y0 + 1));
      }
    }
    return dst;
  }

  static double[] GuidedFilter(double[] p, double[] I, int w, int h, int r, double eps) {
    int n = w * h;
    double[] II = new double[n], Ip = new double[n];
    for (int i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
    double[] mI = BoxFilter(I, w, h, r), mp = BoxFilter(p, w, h, r), mII = BoxFilter(II, w, h, r), mIp = BoxFilter(Ip, w, h, r);
    double[] a = new double[n], b = new double[n];
    for (int i = 0; i < n; i++) {
      double varI = mII[i] - mI[i] * mI[i];
      double covIp = mIp[i] - mI[i] * mp[i];
      a[i] = covIp / (varI + eps);
      b[i] = mp[i] - a[i] * mI[i];
    }
    double[] ma = BoxFilter(a, w, h, r), mb = BoxFilter(b, w, h, r);
    double[] q = new double[n];
    for (int i = 0; i < n; i++) q[i] = ma[i] * I[i] + mb[i];
    return q;
  }

  static double Clamp(double v, double lo, double hi) { return v < lo ? lo : (v > hi ? hi : v); }
  static double Smooth(double t) { t = Clamp(t, 0, 1); return t * t * (3 - 2 * t); }

  public static string Build(string imgPath, string saliencyPath, string outMask, string outEvening) {
    using (var src = new Bitmap(imgPath)) {
      int W = src.Width, H = src.Height;
      var sbd = src.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
      byte[] sb = new byte[sbd.Stride * H];
      Marshal.Copy(sbd.Scan0, sb, 0, sb.Length);
      int stride = sbd.Stride;
      src.UnlockBits(sbd);

      int MS = 320;
      byte[] a320;
      using (var mb = new Bitmap(saliencyPath)) { a320 = GrayFromBitmap(mb, MS, MS); }

      double[] alpha = new double[W * H];
      using (var smallBmp = new Bitmap(MS, MS, PixelFormat.Format24bppRgb)) {
        var bd = smallBmp.LockBits(new Rectangle(0, 0, MS, MS), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
        byte[] bb = new byte[bd.Stride * MS];
        for (int y = 0; y < MS; y++) for (int x = 0; x < MS; x++) {
          byte v = a320[y * MS + x]; int i = y * bd.Stride + x * 3;
          bb[i] = v; bb[i + 1] = v; bb[i + 2] = v;
        }
        Marshal.Copy(bb, 0, bd.Scan0, bb.Length); smallBmp.UnlockBits(bd);
        using (var big = new Bitmap(W, H, PixelFormat.Format24bppRgb)) {
          using (var gr = Graphics.FromImage(big)) {
            gr.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
            gr.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
            gr.DrawImage(smallBmp, 0, 0, W, H);
          }
          byte[] ab = GrayFromBitmap(big, W, H);
          for (int i = 0; i < W * H; i++) alpha[i] = Smooth((ab[i] / 255.0 - 0.25) / 0.5);
        }
      }
      double[] I = new double[W * H];
      for (int i = 0; i < W * H; i++) {
        int y = i / W, x = i % W;
        int k = y * stride + x * 3;
        I[i] = (0.114 * sb[k] + 0.587 * sb[k + 1] + 0.299 * sb[k + 2]) / 255.0;
      }
      double[] q = GuidedFilter(alpha, I, W, H, 10, 0.0008);
      for (int i = 0; i < W * H; i++) alpha[i] = Clamp(q[i], 0, 1);

      // cut the foreground below the plinth base line
      for (int x = 0; x < W; x++) {
        int trim = (int)(0.9 * H + 0.0042 * x);
        for (int y = trim; y < H; y++) alpha[y * W + x] = 0;
      }

      using (var mb = new Bitmap(W, H, PixelFormat.Format32bppArgb)) {
        var bd = mb.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        byte[] bb = new byte[bd.Stride * H];
        for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
          int i = y * bd.Stride + x * 4;
          bb[i] = 255; bb[i + 1] = 255; bb[i + 2] = 255; bb[i + 3] = (byte)(alpha[y * W + x] * 255);
        }
        Marshal.Copy(bb, 0, bd.Scan0, bb.Length); mb.UnlockBits(bd);
        mb.Save(outMask, ImageFormat.Png);
      }

      int[] baseY = new int[W];
      for (int x = 0; x < W; x++) {
        int by = -1;
        for (int y = H - 1; y >= 0; y--) { if (alpha[y * W + x] > 0.5) { by = y; break; } }
        baseY[x] = by;
      }
      int last = -1;
      for (int x = 0; x < W; x++) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
      last = -1;
      for (int x = W - 1; x >= 0; x--) { if (baseY[x] >= 0) last = baseY[x]; else if (last >= 0) baseY[x] = last; }
      for (int x = 0; x < W; x++) if (baseY[x] < 0) baseY[x] = (int)(H * 0.9);

      using (var outBmp = new Bitmap(W, H, PixelFormat.Format24bppRgb)) {
        var obd = outBmp.LockBits(new Rectangle(0, 0, W, H), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
        byte[] ob = new byte[obd.Stride * H];
        for (int y = 0; y < H; y++) {
          for (int x = 0; x < W; x++) {
            int k = y * stride + x * 3;
            double b0 = sb[k], g0 = sb[k + 1], r0 = sb[k + 2];
            double m = alpha[y * W + x];
            double d = baseY[x] - y;
            double sr = r0 * 0.20 + 6.0, sg = g0 * 0.27 + 8.0, sbb = b0 * 0.42 + 14.0;
            double glow = Math.Exp(-(d * d) / (2 * 110.0 * 110.0));
            sr += 16 * glow; sg += 22 * glow; sbb += 34 * glow;
            double gr = r0 * 0.10 + 2.0, gg = g0 * 0.12 + 3.0, gb = b0 * 0.16 + 5.0;
            double groundMix = Smooth((-d + 4) / 14.0);
            double br = sr * (1 - groundMix) + gr * groundMix;
            double bg = sg * (1 - groundMix) + gg * groundMix;
            double bb2 = sbb * (1 - groundMix) + gb * groundMix;
            double er = r0 * 0.70, eg = g0 * 0.74, eb = b0 * 0.84;
            double outR = br * (1 - m) + er * m;
            double outG = bg * (1 - m) + eg * m;
            double outB = bb2 * (1 - m) + eb * m;
            int o = y * obd.Stride + x * 3;
            ob[o] = (byte)Clamp(outB, 0, 255);
            ob[o + 1] = (byte)Clamp(outG, 0, 255);
            ob[o + 2] = (byte)Clamp(outR, 0, 255);
          }
        }
        Marshal.Copy(ob, 0, obd.Scan0, ob.Length); outBmp.UnlockBits(obd);
        ImageCodecInfo jpg = null;
        foreach (var e in ImageCodecInfo.GetImageEncoders()) if (e.MimeType == "image/jpeg") jpg = e;
        var ep = new EncoderParameters(1);
        ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 86L);
        outBmp.Save(outEvening, jpg, ep);
      }
      return "ok " + W + "x" + H;
    }
  }
}
"@

$photoPath = (Resolve-Path $Photo).Path
$salPath = (Resolve-Path $Saliency).Path
if (-not (Test-Path $OutDir)) { New-Item -ItemType Directory -Path $OutDir | Out-Null }
$outDirPath = (Resolve-Path $OutDir).Path
$outMask = Join-Path $outDirPath 'mechet-magas-mask.png'
$outEvening = Join-Path $outDirPath 'mechet-magas-evening.jpg'

Write-Output ([TryonAssets]::Build($photoPath, $salPath, $outMask, $outEvening))
$m = Get-Item $outMask
$e = Get-Item $outEvening
Write-Output ("mask: {0:N1} KB, evening: {1:N1} KB" -f ($m.Length / 1KB), ($e.Length / 1KB))
