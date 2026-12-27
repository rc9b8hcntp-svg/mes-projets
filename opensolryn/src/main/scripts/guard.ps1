# Safety net: if opensolryn stops for any reason (even a crash), bring the Windows taskbar back.
param([int]$ParentPid, [int]$State = 0, [string]$StateFile = '', [switch]$Spawn)
# Node kills its direct children when it dies, but not its grandchildren: relaunch ourselves once.
if ($Spawn) {
  Start-Process powershell.exe -WindowStyle Hidden -ArgumentList ("-NoProfile -NonInteractive -ExecutionPolicy Bypass " +
    "-File `"$PSCommandPath`" -ParentPid $ParentPid -State $State -StateFile `"$StateFile`"")
  exit
}
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Taskbar {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct APPBARDATA {
    public uint cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge; public RECT rc; public IntPtr lParam; }
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr p, IntPtr a, string c, string t);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("shell32.dll")] static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA data);
  public static void Restore(int state) {
    foreach (string cls in new[] { "Shell_TrayWnd", "Shell_SecondaryTrayWnd" }) {
      IntPtr h = IntPtr.Zero;
      while ((h = FindWindowEx(IntPtr.Zero, h, cls, null)) != IntPtr.Zero) {
        ShowWindow(h, 5);
        if (cls == "Shell_TrayWnd") {
          APPBARDATA d = new APPBARDATA();
          d.cbSize = (uint)Marshal.SizeOf(typeof(APPBARDATA)); d.hWnd = h; d.lParam = (IntPtr)state;
          SHAppBarMessage(10, ref d);
        }
      }
    }
  }
}
'@
Wait-Process -Id $ParentPid -ErrorAction SilentlyContinue
# The state file is removed on a clean exit: nothing left to do then.
if ($StateFile -and (Test-Path -LiteralPath $StateFile)) {
  [Taskbar]::Restore($State)
  Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
}
