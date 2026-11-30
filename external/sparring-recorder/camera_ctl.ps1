# 153 ring recorder - read / set webcam controls through Windows (DirectShow camera controls)
# zoom, focus, exposure, white balance, brightness, anti-flicker ... (2026-11-30)
#   camera_ctl.ps1 dump  [camera name]
#   camera_ctl.ps1 set "cc:Focus=manual:7;pa:WhiteBalance=manual:4500;pa:PowerlineFrequency=manual:2"  [camera name]
#   cc = camera control (Pan Tilt Roll Zoom Exposure Iris Focus) / pa = picture (Brightness Contrast Hue Saturation
#   Sharpness Gamma ColorEnable WhiteBalance BacklightComp Gain DigitalMultiplier DigitalMultiplierLimit
#   WhiteBalanceComponent PowerlineFrequency) / auto or manual:<value>. Result: camera_ctl.log next to this file.
# sparring_recorder.py calls "set" with camera_settings.json before every recording (cameras forget after unplug).
param([string]$action = 'dump', [string]$spec = '', [string]$camera = '')
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$log = Join-Path $here 'camera_ctl.log'
if (-not $camera) {
  try { $camera = (Get-Content -LiteralPath (Join-Path $here 'config.json') -Raw -Encoding UTF8 | ConvertFrom-Json).camera } catch { $camera = '' }
}
$cs = @"
using System;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.ComTypes;
namespace Cam153 {
  [ComImport, Guid("29840822-5B84-11D0-BD3B-00A0C911CE86"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface ICreateDevEnum { [PreserveSig] int CreateClassEnumerator([In] ref Guid clsid, out IEnumMoniker e, [In] int flags); }
  [ComImport, Guid("55272A00-42CB-11CE-8135-00AA004BB851"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IPropertyBag {
    [PreserveSig] int Read([In, MarshalAs(UnmanagedType.LPWStr)] string name, [In, Out, MarshalAs(UnmanagedType.Struct)] ref object val, [In] IntPtr log);
    [PreserveSig] int Write([In, MarshalAs(UnmanagedType.LPWStr)] string name, [In, MarshalAs(UnmanagedType.Struct)] ref object val);
  }
  [ComImport, Guid("C6E13370-30AC-11d0-A18C-00A0C9118956"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IAMCameraControl {
    [PreserveSig] int GetRange(int p, out int min, out int max, out int step, out int def, out int caps);
    [PreserveSig] int Set(int p, int v, int flags);
    [PreserveSig] int Get(int p, out int v, out int flags);
  }
  [ComImport, Guid("C6E13360-30AC-11d0-A18C-00A0C9118956"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  public interface IAMVideoProcAmp {
    [PreserveSig] int GetRange(int p, out int min, out int max, out int step, out int def, out int caps);
    [PreserveSig] int Set(int p, int v, int flags);
    [PreserveSig] int Get(int p, out int v, out int flags);
  }
  public static class Cam {
    public static readonly string[] CC = {"Pan","Tilt","Roll","Zoom","Exposure","Iris","Focus"};
    public static readonly string[] PA = {"Brightness","Contrast","Hue","Saturation","Sharpness","Gamma","ColorEnable","WhiteBalance","BacklightComp","Gain","DigitalMultiplier","DigitalMultiplierLimit","WhiteBalanceComponent","PowerlineFrequency"};
    static object Open(string name) {
      ICreateDevEnum de = (ICreateDevEnum)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("62BE5D10-60EB-11d0-BD3B-00A0C911CE86")));
      Guid cat = new Guid("860BB310-5D01-11d0-BD3B-00A0C911CE86");
      IEnumMoniker em; int hr = de.CreateClassEnumerator(ref cat, out em, 0);
      if (hr != 0 || em == null) throw new Exception("no video devices hr=" + hr);
      IMoniker[] m = new IMoniker[1];
      while (em.Next(1, m, IntPtr.Zero) == 0) {
        object bo; Guid bag = typeof(IPropertyBag).GUID;
        m[0].BindToStorage(null, null, ref bag, out bo);
        object v = null; ((IPropertyBag)bo).Read("FriendlyName", ref v, IntPtr.Zero);
        if ((v as string) == name) { object f; Guid fid = new Guid("56a86895-0ad4-11ce-b03a-0020af0ba770"); m[0].BindToObject(null, null, ref fid, out f); return f; }
      }
      throw new Exception("camera not found: " + name);
    }
    static string Caps(int c) { return ((c & 1) != 0 && (c & 2) != 0) ? "auto+manual" : ((c & 1) != 0 ? "auto" : ((c & 2) != 0 ? "manual" : c.ToString())); }
    public static string Dump(string name) {
      object f = Open(name);
      var sb = new System.Text.StringBuilder();
      var cc = f as IAMCameraControl; var pa = f as IAMVideoProcAmp;
      sb.AppendLine("camera " + name + " | cameraControl " + (cc != null) + " | procAmp " + (pa != null));
      for (int i = 0; cc != null && i < CC.Length; i++) {
        int mn, mx, st, df, cp, v, fl;
        if (cc.GetRange(i, out mn, out mx, out st, out df, out cp) != 0) { sb.AppendLine("cc " + CC[i] + ": n/a"); continue; }
        cc.Get(i, out v, out fl);
        sb.AppendLine(String.Format("cc {0}: {1}..{2} step {3} default {4} caps {5} | now {6} ({7})", CC[i], mn, mx, st, df, Caps(cp), v, Caps(fl)));
      }
      for (int i = 0; pa != null && i < PA.Length; i++) {
        int mn, mx, st, df, cp, v, fl;
        if (pa.GetRange(i, out mn, out mx, out st, out df, out cp) != 0) { sb.AppendLine("pa " + PA[i] + ": n/a"); continue; }
        pa.Get(i, out v, out fl);
        sb.AppendLine(String.Format("pa {0}: {1}..{2} step {3} default {4} caps {5} | now {6} ({7})", PA[i], mn, mx, st, df, Caps(cp), v, Caps(fl)));
      }
      Marshal.ReleaseComObject(f);
      return sb.ToString();
    }
    public static string Apply(string name, string spec) {
      object f = Open(name);
      var cc = f as IAMCameraControl; var pa = f as IAMVideoProcAmp;
      var sb = new System.Text.StringBuilder();
      foreach (string raw in spec.Split(';')) {
        string part = raw.Trim(); if (part.Length == 0) continue;
        string[] kv = part.Split('='); string[] left = kv[0].Split(':'); string[] right = kv[1].Split(':');
        bool isCc = left[0] == "cc"; int idx = Array.IndexOf(isCc ? CC : PA, left[1]);
        if (idx < 0) { sb.AppendLine("skip " + part + " (unknown name)"); continue; }
        bool auto = right[0] == "auto"; int val = right.Length > 1 ? int.Parse(right[1]) : 0; int cur, cf;
        int hr;
        if (isCc) { if (cc == null) { sb.AppendLine("skip " + part); continue; } if (auto) { cc.Get(idx, out cur, out cf); val = cur; } hr = cc.Set(idx, val, auto ? 1 : 2); }
        else { if (pa == null) { sb.AppendLine("skip " + part); continue; } if (auto) { pa.Get(idx, out cur, out cf); val = cur; } hr = pa.Set(idx, val, auto ? 1 : 2); }
        sb.AppendLine("set " + part + " -> hr 0x" + hr.ToString("X"));
      }
      Marshal.ReleaseComObject(f);
      return sb.ToString();
    }
  }
}
"@
try {
  if (-not $camera) { throw 'no camera name (config.json camera is empty)' }
  Add-Type -TypeDefinition $cs -Language CSharp
  if ($action -eq 'set') { $out = [Cam153.Cam]::Apply($camera, $spec) + [Cam153.Cam]::Dump($camera) } else { $out = [Cam153.Cam]::Dump($camera) }
  Set-Content -LiteralPath $log -Value ($action + ' ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + "`r`n" + $out) -Encoding UTF8
  Write-Output $out
} catch {
  Set-Content -LiteralPath $log -Value ('ERROR ' + $_.Exception.Message) -Encoding UTF8
  Write-Output ('ERROR ' + $_.Exception.Message)
  exit 1
}
