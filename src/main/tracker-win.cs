// Compiled at runtime by PowerShell Add-Type (C# 5). Reads the foreground window via Win32.
using System; using System.Text; using System.Runtime.InteropServices;
using System.Collections.Generic; using System.Diagnostics;
public static class ZW {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern IntPtr GetThreadDpiAwarenessContext();
  [DllImport("user32.dll")] static extern int GetAwarenessFromDpiAwarenessContext(IntPtr v);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  static Dictionary<uint, string[]> procs = new Dictionary<uint, string[]>();
  const char Q = '"';
  const char BS = '\\';

  static string Esc(string s) {
    if (s == null) return "";
    var b = new StringBuilder();
    foreach (char c in s) {
      if (c == Q) { b.Append(BS); b.Append(Q); }
      else if (c == BS) { b.Append(BS); b.Append(BS); }
      else if (c < 32) b.AppendFormat("{0}u{1:x4}", BS, (int)c);
      else b.Append(c);
    }
    return b.ToString();
  }

  static void Str(StringBuilder j, string key, string val) {
    j.Append(Q).Append(key).Append(Q).Append(':').Append(Q).Append(Esc(val)).Append(Q).Append(',');
  }
  static void Num(StringBuilder j, string key, long val) {
    j.Append(Q).Append(key).Append(Q).Append(':').Append(val).Append(',');
  }
  static void Bool(StringBuilder j, string key, bool val) {
    j.Append(Q).Append(key).Append(Q).Append(':').Append(val ? "true" : "false").Append(',');
  }

  public static string Snapshot() {
    int aware = 0;
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); aware = GetAwarenessFromDpiAwarenessContext(GetThreadDpiAwarenessContext()); } catch {}
    IntPtr h = GetForegroundWindow();
    var j = new StringBuilder("{");
    if (h == IntPtr.Zero) { Bool(j, "none", true); j.Length -= 1; return j.Append('}').ToString(); }
    var t = new StringBuilder(512); GetWindowText(h, t, 512);
    var c = new StringBuilder(256); GetClassName(h, c, 256);
    uint pid; GetWindowThreadProcessId(h, out pid);
    RECT r;
    if (DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(RECT))) != 0) GetWindowRect(h, out r);
    string[] p;
    if (!procs.TryGetValue(pid, out p)) {
      p = new string[] { "", "" };
      try { var pr = Process.GetProcessById((int)pid); p[0] = pr.ProcessName; try { p[1] = pr.MainModule.FileName; } catch {} } catch {}
      if (procs.Count > 500) procs.Clear();
      procs[pid] = p;
    }
    Num(j, "hwnd", h.ToInt64());
    Str(j, "title", t.ToString());
    Str(j, "cls", c.ToString());
    Num(j, "pid", pid);
    Str(j, "proc", p[0]);
    Str(j, "path", p[1]);
    Num(j, "l", r.L); Num(j, "t", r.T); Num(j, "r", r.R); Num(j, "b", r.B);
    Bool(j, "max", IsZoomed(h));
    Bool(j, "min", IsIconic(h));
    Num(j, "aware", aware);
    j.Length -= 1;
    return j.Append('}').ToString();
  }

  // used by the unit test only
  public static string TestEsc(string s) { return Esc(s); }
}
