# Extracts icons through the Windows shell (exe, shortcuts, Recycle Bin, Store apps).
# stdin: one base64 (UTF-8) shell path per line. stdout: one JSON line {k, png} per request.
# -List prints the Start menu Store apps instead.
param([switch]$List)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding $false

if ($List) {
  $apps = @(Get-StartApps | Where-Object { $_.AppID -like '*!*' } | ForEach-Object { @{ name = $_.Name; id = $_.AppID } })
  $json = ConvertTo-Json -InputObject $apps -Compress
  [Console]::Out.WriteLine([Convert]::ToBase64String($utf8.GetBytes($json)))
  exit 0
}

Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
public static class ShellIcon {
  [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
  [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int type, width, height, widthBytes; public ushort planes, bits; public IntPtr data; }
  [StructLayout(LayoutKind.Sequential)] struct BITMAPINFOHEADER {
    public int size, width, height; public short planes, bitCount; public int compression, sizeImage, x, y, used, important; }
  [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellItemImageFactory { [PreserveSig] int GetImage(SIZE size, int flags, out IntPtr bitmap); }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
  static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, [MarshalAs(UnmanagedType.LPStruct)] Guid iid,
    [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory item);
  [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int size, out BITMAP bm);
  [DllImport("gdi32.dll")] static extern int GetDIBits(IntPtr dc, IntPtr bmp, uint start, uint lines, byte[] bits, ref BITMAPINFOHEADER info, uint usage);
  [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr w);
  [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr w, IntPtr dc);

  public static string Png(string path, int px) {
    IShellItemImageFactory item;
    SHCreateItemFromParsingName(path, IntPtr.Zero, typeof(IShellItemImageFactory).GUID, out item);
    IntPtr hbm;
    int hr = item.GetImage(new SIZE { cx = px, cy = px }, 0x4, out hbm); // SIIGBF_ICONONLY
    if (hr != 0) Marshal.ThrowExceptionForHR(hr);
    IntPtr dc = GetDC(IntPtr.Zero);
    try {
      BITMAP bm; GetObject(hbm, Marshal.SizeOf(typeof(BITMAP)), out bm);
      int w = bm.width, h = Math.Abs(bm.height);
      var info = new BITMAPINFOHEADER { size = 40, width = w, height = -h, planes = 1, bitCount = 32 }; // top-down BGRA
      var bits = new byte[w * h * 4];
      GetDIBits(dc, hbm, 0, (uint)h, bits, ref info, 0);
      bool alpha = false;
      for (int i = 3; i < bits.Length; i += 4) if (bits[i] != 0) { alpha = true; break; }
      if (!alpha) for (int i = 3; i < bits.Length; i += 4) bits[i] = 255;
      using (var image = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
      using (var output = new MemoryStream()) {
        var locked = image.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb);
        Marshal.Copy(bits, 0, locked.Scan0, bits.Length);
        image.UnlockBits(locked);
        image.Save(output, ImageFormat.Png);
        return Convert.ToBase64String(output.ToArray());
      }
    } finally { ReleaseDC(IntPtr.Zero, dc); DeleteObject(hbm); }
  }
}
'@

$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput(), $utf8)
while ($null -ne ($line = $reader.ReadLine())) {
  $key = $line.Trim()
  if (-not $key) { continue }
  $png = ''
  try { $png = [ShellIcon]::Png($utf8.GetString([Convert]::FromBase64String($key)), 96) } catch { }
  [Console]::Out.WriteLine('{"k":"' + $key + '","png":"' + $png + '"}')
  [Console]::Out.Flush()
}
