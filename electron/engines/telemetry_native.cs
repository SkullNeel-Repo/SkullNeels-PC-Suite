using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Management;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

[assembly: AssemblyTitle("SkullNeel's PC Suite Telemetry Helper")]
[assembly: AssemblyDescription("User-mode hardware and ETW telemetry service")]
[assembly: AssemblyCompany("SkullNeel")]
[assembly: AssemblyProduct("SkullNeel's PC Suite")]
[assembly: AssemblyVersion("2.9.10.0")]
[assembly: AssemblyFileVersion("2.9.10.0")]

public static class SkullNeelTelemetry {
  // ── Optional Legacy Shared-Memory Readers (bonus only, zero dependency) ────
  [StructLayout(LayoutKind.Sequential, Pack = 1)]
  struct MahmHeader {
    public uint sig; public uint ver; public uint hsz; public uint num; public uint esz;
    public int time; public uint ngpu; public uint gsz;
  }

  [StructLayout(LayoutKind.Sequential, Pack = 1, CharSet = CharSet.Ansi)]
  struct MahmEntry {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string srcName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string srcUnits;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string localName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string localUnits;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string fmt;
    public float data; public float minL; public float maxL; public uint flags; public uint gpu; public uint srcId;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct FILETIME {
    public uint dwLowDateTime;
    public uint dwHighDateTime;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct NvmlUtilization {
    public uint gpu;
    public uint memory;
  }

  // ── Win32 Core + Window + Fullscreen Notification P/Invoke ──────────────────
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool GetSystemTimes(out FILETIME idleTime, out FILETIME kernelTime, out FILETIME userTime);

  const uint LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR = 0x00000100;
  const uint LOAD_LIBRARY_SEARCH_SYSTEM32 = 0x00000800;

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern IntPtr LoadLibraryEx(string lpFileName, IntPtr hFile, uint dwFlags);

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool FreeLibrary(IntPtr hModule);

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Ansi)]
  static extern IntPtr GetProcAddress(IntPtr hModule, string procName);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct PROCESSENTRY32W {
    public uint dwSize; public uint cntUsage; public uint th32ProcessID;
    public IntPtr th32DefaultHeapID; public uint th32ModuleID; public uint cntThreads;
    public uint th32ParentProcessID; public int pcPriClassBase; public uint dwFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
  }

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool CloseHandle(IntPtr hObject);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool QueryFullProcessImageNameW(IntPtr hProcess, uint dwFlags, StringBuilder lpExeName, ref uint lpdwSize);
  [DllImport("psapi.dll", SetLastError = true)]
  static extern int EmptyWorkingSet(IntPtr hProcess);

  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out WIN_RECT lpRect);
  delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
  [DllImport("user32.dll", SetLastError = true)]
  static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int pquns);
  [DllImport("shell32.dll")] static extern void SHChangeNotify(int wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

  const int GWL_EXSTYLE = -20;
  const int WS_EX_TOOLWINDOW = 0x00000080;
  const int DWMWA_CLOAKED = 14;

  [StructLayout(LayoutKind.Sequential)]
  struct WIN_RECT {
    public int Left;
    public int Top;
    public int Right;
    public int Bottom;
  }

  const uint WINEVENT_OUTOFCONTEXT = 0x0000;
  const uint WINEVENT_SKIPOWNPROCESS = 0x0002;
  const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
  const uint EVENT_SYSTEM_MOVESIZEEND = 0x000B;
  const uint EVENT_SYSTEM_SWITCHEND = 0x0015;
  const uint EVENT_SYSTEM_MINIMIZEEND = 0x0017;
  const uint WM_QUIT = 0x0012;
  const int OBJID_WINDOW = 0;

  [StructLayout(LayoutKind.Sequential)]
  struct WinEventPoint { public int x; public int y; }

  [StructLayout(LayoutKind.Sequential)]
  struct WinEventMsg {
    public IntPtr hwnd;
    public uint message;
    public IntPtr wParam;
    public IntPtr lParam;
    public uint time;
    public WinEventPoint pt;
  }

  delegate void WinEventDelegate(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime);

  [DllImport("user32.dll")]
  static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr hmodWinEventProc, WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags);

  [DllImport("user32.dll")]
  static extern bool UnhookWinEvent(IntPtr hWinEventHook);

  [DllImport("user32.dll")]
  static extern int GetMessage(out WinEventMsg lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

  [DllImport("user32.dll")]
  static extern bool TranslateMessage(ref WinEventMsg lpMsg);

  [DllImport("user32.dll")]
  static extern IntPtr DispatchMessage(ref WinEventMsg lpMsg);

  [DllImport("user32.dll")]
  static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

  [DllImport("kernel32.dll")]
  static extern uint GetCurrentThreadId();

  // ── In-Process NVIDIA NVML Delegates ──────────────────────────────────────
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvmlInitDel();
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvmlShutdownDel();
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvmlDeviceGetCountDel(out uint count);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int NvmlDeviceGetHandleDel(uint index, out IntPtr device);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl, CharSet = CharSet.Ansi)]
  delegate int NvmlDeviceGetNameDel(IntPtr device, StringBuilder name, uint length);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int NvmlDeviceGetUtilDel(IntPtr device, out NvmlUtilization util);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int NvmlDeviceGetTempDel(IntPtr device, uint sensorType, out uint temp);

  // ── User-Mode AMD ADL (atiadlxx.dll) Delegates (Official User-Mode Display Library) ──
  [StructLayout(LayoutKind.Sequential)]
  struct AdlTemperature {
    public int iSize;
    public int iTemperature; // millidegrees Celsius
  }
  [StructLayout(LayoutKind.Sequential)]
  struct AdlPmActivity {
    public int iSize;
    public int iEngineClock;
    public int iMemoryClock;
    public int iVddc;
    public int iActivityPercent;
    public int iCurrentPerformanceLevel;
    public int iCurrentBusSpeed;
    public int iCurrentBusLanes;
    public int iMaximumBusLanes;
    public int iReserved;
  }
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate IntPtr AdlMainMallocCallback(int size);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2MainControlCreateDel(AdlMainMallocCallback callback, int iEnumConnectedAdapters, out IntPtr context);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2MainControlDestroyDel(IntPtr context);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2AdapterNumberOfAdaptersGetDel(IntPtr context, out int lpNumAdapters);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2Overdrive5TemperatureGetDel(IntPtr context, int iAdapterIndex, int iThermalControllerIndex, ref AdlTemperature lpTemperature);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2Overdrive5CurrentActivityGetDel(IntPtr context, int iAdapterIndex, ref AdlPmActivity lpActivity);
  [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
  delegate int Adl2OverdriveNTemperatureGetDel(IntPtr context, int iAdapterIndex, int iTemperatureType, out int iTemp);

  // ── Native Windows ETW FPS Consumer Structs & P/Invoke ────────────────────
  [StructLayout(LayoutKind.Sequential)]
  struct WNODE_HEADER {
    public uint BufferSize; public uint ProviderId; public ulong HistoricalContext;
    public long TimeStamp; public Guid Guid; public uint ClientContext; public uint Flags;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_TRACE_PROPERTIES {
    public WNODE_HEADER Wnode;
    public uint BufferSize; public uint MinimumBuffers; public uint MaximumBuffers;
    public uint MaximumFileSize; public uint LogFileMode; public uint FlushTimer;
    public uint EnableFlags; public int AgeLimit; public uint NumberOfBuffers;
    public uint FreeBuffers; public uint EventsLost; public uint BuffersWritten;
    public uint LogBuffersLost; public uint RealTimeBuffersLost; public IntPtr LoggerThreadId;
    public uint LogFileNameOffset; public uint LoggerNameOffset;
  }

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct TRACE_PROPS_RT {
    public EVENT_TRACE_PROPERTIES Props;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string LoggerName;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_TRACE_HEADER {
    public ushort Size; public ushort FieldTypeFlags; public byte Type; public byte Level;
    public ushort Version; public int ThreadId; public int ProcessId; public long TimeStamp;
    public Guid Guid; public uint KernelTime; public uint UserTime;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct ETW_BUFFER_CONTEXT { public byte ProcessorNumber; public byte Alignment; public ushort LoggerId; }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_TRACE {
    public EVENT_TRACE_HEADER Header;
    public uint InstanceId; public uint ParentInstanceId; public Guid ParentGuid;
    public IntPtr MofData; public uint MofLength; public ETW_BUFFER_CONTEXT BufferContext;
  }

  [StructLayout(LayoutKind.Sequential, Size = 0xac, CharSet = CharSet.Unicode)]
  struct TIME_ZONE_INFORMATION {
    public uint Bias;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string StandardName;
    [MarshalAs(UnmanagedType.ByValArray, ArraySubType = UnmanagedType.U2, SizeConst = 8)] public ushort[] StandardDate;
    public uint StandardBias;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DaylightName;
    [MarshalAs(UnmanagedType.ByValArray, ArraySubType = UnmanagedType.U2, SizeConst = 8)] public ushort[] DaylightDate;
    public uint DaylightBias;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct TRACE_LOGFILE_HEADER {
    public uint BufferSize; public uint Version; public uint ProviderVersion; public uint NumberOfProcessors;
    public long EndTime; public uint TimerResolution; public uint MaximumFileSize; public uint LogFileMode;
    public uint BuffersWritten; public uint StartBuffers; public uint PointerSize; public uint EventsLost;
    public uint CpuSpeedInMHz; public IntPtr LoggerName; public IntPtr LogFileName;
    public TIME_ZONE_INFORMATION TimeZone;
    public long BootTime; public long PerfFreq; public long StartTime; public uint ReservedFlags; public uint BuffersLost;
  }

  [UnmanagedFunctionPointer(CallingConvention.Winapi)]
  delegate uint BufferCallbackDel(IntPtr logfile);

  [UnmanagedFunctionPointer(CallingConvention.Winapi)]
  delegate void EventRecordCallbackDel(IntPtr pEventRecord);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct EVENT_TRACE_LOGFILE {
    [MarshalAs(UnmanagedType.LPWStr)] public string LogFileName;
    [MarshalAs(UnmanagedType.LPWStr)] public string LoggerName;
    public long CurrentTime;
    public uint BuffersRead;
    public uint ProcessTraceMode;
    public EVENT_TRACE CurrentEvent;
    public TRACE_LOGFILE_HEADER LogfileHeader;
    public BufferCallbackDel BufferCallback;
    public uint BufferSize;
    public uint Filled;
    public uint EventsLost;
    public EventRecordCallbackDel EventRecordCallback;
    public uint IsKernelTrace;
    public IntPtr Context;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_DESCRIPTOR {
    public ushort Id;
    public byte Version;
    public byte Channel;
    public byte Level;
    public byte Opcode;
    public ushort Task;
    public ulong Keyword;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_HEADER {
    public ushort Size;
    public ushort HeaderType;
    public ushort Flags;
    public ushort EventProperty;
    public uint ThreadId;
    public uint ProcessId;
    public long TimeStamp;
    public Guid ProviderId;
    public EVENT_DESCRIPTOR EventDescriptor;
    public ulong ProcessorTime;
    public Guid ActivityId;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_RECORD {
    public EVENT_HEADER EventHeader;
    public ETW_BUFFER_CONTEXT BufferContext;
    public ushort ExtendedDataCount;
    public ushort UserDataLength;
    public IntPtr ExtendedData;
    public IntPtr UserData;
    public IntPtr UserContext;
  }

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
  static extern uint StartTraceW(out ulong sessionHandle, string sessionName, ref TRACE_PROPS_RT props);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
  static extern uint ControlTraceW(ulong sessionHandle, string sessionName, ref TRACE_PROPS_RT props, uint controlCode);

  [DllImport("advapi32.dll")]
  static extern uint EnableTraceEx2(
    ulong traceHandle, ref Guid providerId, uint controlCode, byte level,
    ulong matchAnyKeyword, ulong matchAllKeyword, uint timeout, IntPtr enableParams
  );

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern ulong OpenTraceW(ref EVENT_TRACE_LOGFILE logfile);

  [DllImport("advapi32.dll")]
  static extern uint ProcessTrace(ulong[] handles, uint handleCount, IntPtr startTime, IntPtr endTime);

  [DllImport("advapi32.dll")]
  static extern uint CloseTrace(ulong traceHandle);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode)]
  static extern uint QueryAllTracesW(IntPtr[] propertyArray, uint propertyArrayCount, out uint sessionCount);

  [DllImport("tdh.dll")]
  static extern uint TdhGetEventInformation(
    IntPtr pEvent, uint tdhContextCount, IntPtr pTdhContext,
    IntPtr pBuffer, ref uint pBufferSize
  );

  [StructLayout(LayoutKind.Sequential)]
  struct TRACE_EVENT_INFO_HDR {
    public Guid ProviderGuid;
    public Guid EventGuid;
    public uint E1, E2, E3, E4;
    public uint DecodingSource;
    public uint ProviderNameOffset;
    public uint LevelNameOffset;
    public uint ChannelNameOffset;
    public uint KeywordsNameOffset;
    public uint TaskNameOffset;
    public uint OpcodeNameOffset;
    public uint EventMessageOffset;
    public uint ProviderMessageOffset;
    public uint BinaryXMLOffset;
    public uint BinaryXMLSize;
    public uint ActivityIDNameOffset;
    public uint RelatedActivityIDNameOffset;
    public uint PropertyCount;
    public uint TopLevelPropertyCount;
    public uint Flags;
  }

  [StructLayout(LayoutKind.Sequential)]
  struct EVENT_PROPERTY_INFO_ENTRY {
    public uint Flags;
    public uint NameOffset;
    public ushort InType;
    public ushort OutType;
    public uint MapNameOffset;
    public ushort Count;
    public ushort Length;
    public uint Reserved;
  }

  // ── Shared Telemetry State ────────────────────────────────────────────────
  static string _wmiGpuName = "";
  static bool _wmiGpuAttempted = false;
  static byte[] _mahmBuf = null;
  static readonly byte[] _rtssNameBuf = new byte[260];

  static ulong _prevIdle = 0, _prevKernel = 0, _prevUser = 0;
  static bool _hasPrevCpu = false;

  static volatile bool _running = true;
  static volatile bool _wantHw = false;
  static volatile bool _wantBw = false;
  static volatile bool _wantFps = false;
  static volatile bool _wantAppBw = false;
  static volatile int _intervalMs = 1000;
  static readonly AutoResetEvent _wakeEvent = new AutoResetEvent(false);
  static readonly AutoResetEvent _bwWakeEvent = new AutoResetEvent(false);
  static readonly object _stdoutLock = new object();

  static void EmitStdoutLine(string line) {
    if (string.IsNullOrEmpty(line)) return;
    lock (_stdoutLock) {
      try {
        Console.WriteLine(line);
        Console.Out.Flush();
      } catch {}
    }
  }

  // 64-bit monotonic clock immune to the 24.9-day Environment.TickCount 32-bit wraparound
  static readonly Stopwatch _monoClock = Stopwatch.StartNew();
  static long MonotonicMs() { return _monoClock.ElapsedMilliseconds; }

  // Lazy in-process NVIDIA NVML (multi-GPU aware, System32-safe LoadLibraryEx)
  static bool _nvmlAttempted = false;
  static bool _nvmlReady = false;
  static IntPtr _nvmlLib = IntPtr.Zero;
  static readonly List<IntPtr> _nvmlDevices = new List<IntPtr>();
  static readonly List<string> _nvmlGpuNames = new List<string>();
  static string _nvmlGpuName = "";
  static NvmlShutdownDel _nvmlShutdown = null;
  static NvmlDeviceGetUtilDel _nvmlGetUtil = null;
  static NvmlDeviceGetTempDel _nvmlGetTemp = null;
  static long _lastNvmlPollMs = 0;
  static float _cachedNvmlUsage = -1f;
  static float _cachedNvmlTemp = -1f;

  // Lazy in-process AMD ADL (100% user-mode atiadlxx.dll from System32)
  static bool _adlAttempted = false;
  static bool _adlReady = false;
  static IntPtr _adlLib = IntPtr.Zero;
  static IntPtr _adlContext = IntPtr.Zero;
  static int _adlAdapterCount = 0;
  static AdlMainMallocCallback _adlMallocKeepAlive = null;
  static Adl2MainControlDestroyDel _adlDestroy = null;
  static Adl2Overdrive5TemperatureGetDel _adlGetTemp5 = null;
  static Adl2OverdriveNTemperatureGetDel _adlGetTempN = null;
  static Adl2Overdrive5CurrentActivityGetDel _adlGetActivity5 = null;
  static long _lastAdlPollMs = 0;
  static float _cachedAdlUsage = -1f;
  static float _cachedAdlTemp = -1f;

  // Backoff timers for optional read-only shared-memory probes
  static long _nextMahmProbeMs = 0;
  static long _nextRtssProbeMs = 0;

  // PDH GPU-Engine universal fallback (NVIDIA/AMD/Intel) with periodic dynamic instance refresh
  static bool _pdhGpuReady = false;
  static readonly Dictionary<string, PerformanceCounter> _pdhGpuCounterMap = new Dictionary<string, PerformanceCounter>(StringComparer.OrdinalIgnoreCase);
  static long _lastPdhGpuPollMs = 0;
  static long _lastPdhGpuRefreshMs = 0;
  static float _cachedPdhGpuUsage = -1f;

  // PDH driverless ACPI Thermal Zone fallback (works on laptops & ACPI boards without kernel drivers)
  static bool _pdhThermAttempted = false;
  static readonly List<PerformanceCounter> _pdhThermCounters = new List<PerformanceCounter>();
  static long _lastThermMs = 0;
  static long _thermPollIntervalMs = 5000;
  static float _cachedThermTemp = -1f;

  static readonly Regex VirtualDescRegex = new Regex(
    "Virtual|Hyper-V|WSL|Loopback|TAP|TUN|Wintun|KM-TEST|Bluetooth",
    RegexOptions.IgnoreCase | RegexOptions.Compiled
  );

  static NetworkInterface[] _cachedNics = new NetworkInterface[0];
  static string _cachedNicSignature = "";
  static int _bwTick = 0;
  static readonly List<IntPtr> _hudHwnds = new List<IntPtr>();
  static volatile int _hudCount = 0;
  static readonly object _hudLock = new object();
  static WinEventDelegate _winEventProc = null;
  static volatile uint _winEventThreadId = 0;
  static long _lastWinEventAssertTicks = 0;
  static System.Threading.Timer _winEventSettleTimer = null;

  static bool IsOwnHudHwnd(IntPtr hwnd) {
    if (hwnd == IntPtr.Zero) return false;
    lock (_hudLock) {
      for (int i = 0; i < _hudHwnds.Count; i++) {
        if (_hudHwnds[i] == hwnd) return true;
      }
    }
    return false;
  }

  static void OnWinEventCallback(IntPtr hWinEventHook, uint eventType, IntPtr hwnd, int idObject, int idChild, uint dwEventThread, uint dwmsEventTime) {
    if (!_running || _hudCount == 0) return;
    if (idObject != OBJID_WINDOW) return;
    if (hwnd != IntPtr.Zero && IsOwnHudHwnd(hwnd)) return;

    long nowTicks = Stopwatch.GetTimestamp();
    long prevTicks = Interlocked.Read(ref _lastWinEventAssertTicks);
    long minGap = (Stopwatch.Frequency * 40) / 1000;
    if (nowTicks - prevTicks < minGap) return;
    Interlocked.Exchange(ref _lastWinEventAssertTicks, nowTicks);

    AssertHudTopmostNative();
    System.Threading.Timer t = _winEventSettleTimer;
    if (t != null) {
      try { t.Change(220, System.Threading.Timeout.Infinite); } catch {}
    }
  }

  static void WinEventLoop() {
    IntPtr hookFg = IntPtr.Zero;
    IntPtr hookMove = IntPtr.Zero;
    IntPtr hookSwitch = IntPtr.Zero;
    try {
      _winEventThreadId = GetCurrentThreadId();
      _winEventProc = new WinEventDelegate(OnWinEventCallback);
      _winEventSettleTimer = new System.Threading.Timer(delegate(object state) {
        if (_running) AssertHudTopmostNative();
      }, null, System.Threading.Timeout.Infinite, System.Threading.Timeout.Infinite);

      uint flags = WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS;
      hookFg = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero, _winEventProc, 0, 0, flags);
      hookMove = SetWinEventHook(EVENT_SYSTEM_MOVESIZEEND, EVENT_SYSTEM_MOVESIZEEND, IntPtr.Zero, _winEventProc, 0, 0, flags);
      hookSwitch = SetWinEventHook(EVENT_SYSTEM_SWITCHEND, EVENT_SYSTEM_MINIMIZEEND, IntPtr.Zero, _winEventProc, 0, 0, flags);

      if (hookFg != IntPtr.Zero || hookMove != IntPtr.Zero || hookSwitch != IntPtr.Zero) {
        WinEventMsg msg;
        while (_running && GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) {
          TranslateMessage(ref msg);
          DispatchMessage(ref msg);
        }
      }
    } catch {
    } finally {
      if (hookFg != IntPtr.Zero) { try { UnhookWinEvent(hookFg); } catch {} }
      if (hookMove != IntPtr.Zero) { try { UnhookWinEvent(hookMove); } catch {} }
      if (hookSwitch != IntPtr.Zero) { try { UnhookWinEvent(hookSwitch); } catch {} }
      System.Threading.Timer t = _winEventSettleTimer;
      _winEventSettleTimer = null;
      if (t != null) { try { t.Dispose(); } catch {} }
      _winEventThreadId = 0;
    }
  }

  static void StopWinEventLoop() {
    uint tid = _winEventThreadId;
    if (tid != 0) {
      try { PostThreadMessage(tid, WM_QUIT, IntPtr.Zero, IntPtr.Zero); } catch {}
    }
  }

  static void AssertHudTopmostNative() {
    IntPtr[] list;
    lock (_hudLock) {
      if (_hudHwnds.Count == 0) return;
      list = _hudHwnds.ToArray();
    }
    IntPtr HWND_TOPMOST = new IntPtr(-1);
    // SWP_ASYNCWINDOWPOS (0x4000) ensures helper thread never stalls on target window's UI loop
    const uint FLAGS = 0x0002 /* NOMOVE */ | 0x0001 /* NOSIZE */ | 0x0010 /* NOACTIVATE */ | 0x4000 /* ASYNCWINDOWPOS */;
    foreach (IntPtr h in list) {
      if (h != IntPtr.Zero && IsWindow(h) && IsWindowVisible(h)) {
        SetWindowPos(h, HWND_TOPMOST, 0, 0, 0, 0, FLAGS);
      }
    }
  }

  // ── Shared User-Mode ETW Session Lifecycle Helper ─────────────────────────
  delegate TRACE_PROPS_RT TracePropsBuilder();
  delegate void TraceLoopEntry(int generation);

  sealed class EtwSessionState {
    public readonly string BaseSessionName;
    public readonly object Lock = new object();
    public string ActiveSessionName;
    public ulong SessionHandle;
    public long OpenHandle;
    public volatile bool Active;
    public volatile int Status = -1; // -1=off, 0=ok, 5=access_denied, >0=win32_err
    public Thread TraceThread;
    public EventRecordCallbackDel CallbackKeepAlive;
    int _generation = 0;

    public EtwSessionState(string baseName) {
      BaseSessionName = baseName;
      ActiveSessionName = baseName;
    }

    public int BeginThread(ulong sessionHandle, string activeName, EventRecordCallbackDel callback, TraceLoopEntry loopEntry, string threadName) {
      int gen;
      lock (Lock) {
        gen = ++_generation;
        SessionHandle = sessionHandle;
        ActiveSessionName = activeName;
        CallbackKeepAlive = callback;
        Active = true;
        Status = 0;
        TraceThread = new Thread(delegate() { loopEntry(gen); }) {
          IsBackground = true,
          Priority = ThreadPriority.BelowNormal,
          Name = threadName
        };
        TraceThread.Start();
      }
      return gen;
    }

    public bool IsCurrentGeneration(int gen) {
      lock (Lock) {
        return _generation == gen;
      }
    }

    public void SetOpenHandle(ulong handle) {
      Interlocked.Exchange(ref OpenHandle, unchecked((long)handle));
    }

    public void CloseOpenHandle() {
      long raw = Interlocked.Exchange(ref OpenHandle, 0);
      ulong h = unchecked((ulong)raw);
      if (h != 0 && h != ulong.MaxValue) {
        try { CloseTrace(h); } catch {}
      }
    }

    public void FinishTraceThread(int gen, TracePropsBuilder buildProps) {
      bool stillOwner = false;
      ulong sessHandle = 0;
      string sessName = BaseSessionName;
      lock (Lock) {
        if (_generation == gen) {
          stillOwner = true;
          sessHandle = SessionHandle;
          sessName = ActiveSessionName;
          Active = false;
          SessionHandle = 0;
        }
      }
      CloseOpenHandle();
      if (stillOwner && sessHandle != 0) {
        try {
          TRACE_PROPS_RT p = buildProps();
          ControlTraceW(sessHandle, sessName, ref p, 1);
        } catch {}
      }
    }

    public void StopSession(TracePropsBuilder buildProps) {
      ulong sessHandle;
      string sessName;
      Thread threadToJoin;
      lock (Lock) {
        _generation++;
        Active = false;
        if (Status == 0) Status = -1;
        sessHandle = SessionHandle;
        sessName = ActiveSessionName;
        SessionHandle = 0;
        threadToJoin = TraceThread;
        TraceThread = null;
      }
      try {
        TRACE_PROPS_RT p = buildProps();
        ControlTraceW(sessHandle, sessName, ref p, 1);
      } catch {}
      CloseOpenHandle();
      if (threadToJoin != null && threadToJoin.IsAlive && threadToJoin != Thread.CurrentThread) {
        try { threadToJoin.Join(1500); } catch {}
      }
      // Clear callback delegate only after ProcessTrace thread has stopped (bounded wait)
      if (threadToJoin == null || !threadToJoin.IsAlive) {
        lock (Lock) {
          CallbackKeepAlive = null;
        }
      }
    }
  }

  static readonly Regex OrphanTraceRegex = new Regex(@"^SkullNeel(?:Fps|AppBw)Trace_(\d+)$", RegexOptions.IgnoreCase | RegexOptions.Compiled);

  static void ReapOrphanedTraceSessions() {
    const int MAX_SESSIONS = 64;
    IntPtr[] ptrs = new IntPtr[MAX_SESSIONS];
    int propsSize = Marshal.SizeOf(typeof(TRACE_PROPS_RT));
    int loggerNameOffset = (int)Marshal.OffsetOf(typeof(TRACE_PROPS_RT), "LoggerName");
    try {
      for (int i = 0; i < MAX_SESSIONS; i++) {
        ptrs[i] = Marshal.AllocHGlobal(propsSize);
        TRACE_PROPS_RT p = new TRACE_PROPS_RT();
        p.Props.Wnode.BufferSize = (uint)propsSize;
        p.Props.LoggerNameOffset = (uint)loggerNameOffset;
        Marshal.StructureToPtr(p, ptrs[i], false);
      }
      uint count = 0;
      uint rc = QueryAllTracesW(ptrs, MAX_SESSIONS, out count);
      if (rc != 0 || count == 0) return;
      uint limit = Math.Min(count, (uint)MAX_SESSIONS);
      int selfPid = Process.GetCurrentProcess().Id;
      for (uint i = 0; i < limit; i++) {
        string name = Marshal.PtrToStringUni(new IntPtr(ptrs[i].ToInt64() + loggerNameOffset));
        if (string.IsNullOrEmpty(name)) continue;
        Match m = OrphanTraceRegex.Match(name);
        if (!m.Success) continue;
        int ownerPid;
        if (!int.TryParse(m.Groups[1].Value, out ownerPid) || ownerPid <= 0 || ownerPid == selfPid) continue;
        bool alive = false;
        try {
          using (Process proc = Process.GetProcessById(ownerPid)) {
            alive = !proc.HasExited;
          }
        } catch (ArgumentException) {
          alive = false;
        } catch {
          alive = true; // Access denied or race: assume alive and never touch
        }
        if (!alive) {
          try {
            TRACE_PROPS_RT stopP = new TRACE_PROPS_RT();
            stopP.Props.Wnode.BufferSize = (uint)propsSize;
            stopP.Props.Wnode.Flags = 0x00020000;
            stopP.Props.LoggerNameOffset = (uint)loggerNameOffset;
            ControlTraceW(0, name, ref stopP, 1);
          } catch {}
        }
      }
    } catch {
    } finally {
      for (int i = 0; i < MAX_SESSIONS; i++) {
        if (ptrs[i] != IntPtr.Zero) {
          try { Marshal.FreeHGlobal(ptrs[i]); } catch {}
        }
      }
    }
  }

  // ── 100% Driver-Free User-Mode Telemetry (Zero Ring-0 Kernel Drivers) ──────

  // ── Standalone Native Windows ETW FPS Tracker ─────────────────────────────
  static class EtwFpsTracker {
    static readonly Guid DXGI_GUID = new Guid("CA11C036-0102-4A2D-A6AD-F03CFED5D3C9");
    static readonly Guid D3D9_GUID = new Guid("783ACA0A-790E-4D7F-8451-AA850511C6B9");
    static readonly Guid DXGK_GUID = new Guid("802EC45A-1E99-4B83-9920-87C98277BA9D");

    const string SESSION_NAME = "SkullNeelFpsTrace";
    static readonly EtwSessionState _session = new EtwSessionState(SESSION_NAME);
    public static uint LastRcDxgi = 0;
    public static uint LastRcD3d9 = 0;
    public static uint LastRcDxgk = 0;
    const int DXGI_ID_1 = unchecked((int)0xCA11C036);
    const int D3D9_ID_1 = 0x783ACA0A;
    const int DXGK_ID_1 = unchecked((int)0x802EC45A);
    const int STREAM_COUNT = 6; // 0=DXGI(42), 1=DXGI_MPO(55), 2=D3D9(1), 3=DxgKrnl(171/215), 4=DxgKrnl(184), 5=DxgKrnl_Flip(469->259)
    const int RING_CAP = 2048;

    static readonly int _offUserDataLen = (int)Marshal.OffsetOf(typeof(EVENT_RECORD), "UserDataLength");
    static readonly int _offUserData = (int)Marshal.OffsetOf(typeof(EVENT_RECORD), "UserData");

    sealed class TimestampRing {
      public readonly long[] Ts = new long[RING_CAP];
      public int Head = 0;   // Next write index
      public int Count = 0;  // Valid items <= RING_CAP
      public long LastTs = 0;
      public long LastRecvQpc = 0;

      public void Push(long tsEvent, long recvQpc, long minGapQpc) {
        if (tsEvent <= 0) return;
        long gapFloor = tsEvent > 10000000000000000L ? 100L : minGapQpc; // ~0.01ms duplicate floor (never drops burst/FG frames)
        if (Count > 0) {
          if (tsEvent > LastTs) {
            if ((tsEvent - LastTs) < gapFloor) return;
          } else {
            // Preserve slightly out-of-order multi-core ETW timestamps (within 50ms) in sorted order
            long maxReorder = tsEvent > 10000000000000000L ? 500000L : (minGapQpc * 5000L);
            if ((LastTs - tsEvent) > maxReorder) return;
            int pos = Head;
            int steps = 0;
            int maxScan = Math.Min(Count, 32);
            while (steps < maxScan) {
              int prev = (pos - 1 + RING_CAP) % RING_CAP;
              long prevTs = Ts[prev];
              long diff = tsEvent - prevTs;
              if (diff >= 0) {
                if (diff < gapFloor) return;
                break;
              }
              if ((prevTs - tsEvent) < gapFloor) return;
              pos = prev;
              steps++;
            }
            if (steps == maxScan) return;
            int cur = Head;
            for (int i = 0; i < steps; i++) {
              int prev = (cur - 1 + RING_CAP) % RING_CAP;
              Ts[cur] = Ts[prev];
              cur = prev;
            }
            Ts[pos] = tsEvent;
            Head = (Head + 1) % RING_CAP;
            if (Count < RING_CAP) Count++;
            if (recvQpc > LastRecvQpc) LastRecvQpc = recvQpc;
            return;
          }
        }
        Ts[Head] = tsEvent;
        Head = (Head + 1) % RING_CAP;
        if (Count < RING_CAP) Count++;
        LastTs = tsEvent;
        LastRecvQpc = recvQpc;
      }
    }

    struct PendingFlipEntry {
      public uint SubmitSeq;
      public uint Pid;
      public long EnqueuedQpc;
      public bool Consumed;
    }

    const int FLIP_MAP_SIZE = 4096;
    const int FLIP_MAP_MASK = FLIP_MAP_SIZE - 1;
    static readonly PendingFlipEntry[] _pendingFlips = new PendingFlipEntry[FLIP_MAP_SIZE];

    // Cached TDH layout for DxgKrnl MMIOFlipMultiPlaneOverlay (259) keyed by (eid << 8) | ver
    static readonly Dictionary<uint, long> _mmioFlipSeqLayout = new Dictionary<uint, long>();

    static void ResolveMmioFlipSeqLayout(IntPtr pRec, ushort eid, byte ver, out int offset, out int size) {
      offset = 16;
      size = 8;
      uint cacheKey = ((uint)eid << 8) | (uint)ver;
      long packed;
      lock (_mmioFlipSeqLayout) {
        if (_mmioFlipSeqLayout.TryGetValue(cacheKey, out packed)) {
          offset = (int)(packed & 0xFFFF);
          size = (int)((packed >> 16) & 0xFFFF);
          return;
        }
      }
      uint sz = 16384;
      IntPtr buf = IntPtr.Zero;
      bool resolved = false;
      try {
        uint tdhRc = 122; // ERROR_INSUFFICIENT_BUFFER
        for (int attempt = 0; attempt < 2; attempt++) {
          if (buf != IntPtr.Zero) {
            Marshal.FreeHGlobal(buf);
            buf = IntPtr.Zero;
          }
          if (sz == 0 || sz > 262144) break;
          buf = Marshal.AllocHGlobal((int)sz);
          tdhRc = TdhGetEventInformation(pRec, 0, IntPtr.Zero, buf, ref sz);
          if (tdhRc != 122) break;
        }
        if (tdhRc == 0 && buf != IntPtr.Zero) {
          uint topCount = (uint)Marshal.ReadInt32(buf, (int)Marshal.OffsetOf(typeof(TRACE_EVENT_INFO_HDR), "TopLevelPropertyCount"));
          uint teiSize = (uint)Marshal.SizeOf(typeof(TRACE_EVENT_INFO_HDR));
          uint epiSize = (uint)Marshal.SizeOf(typeof(EVENT_PROPERTY_INFO_ENTRY));
          int curOff = 0;
          for (uint i = 0; i < topCount; i++) {
            uint entryOff = teiSize + i * epiSize;
            if (entryOff + epiSize > sz) break;
            IntPtr ep = new IntPtr(buf.ToInt64() + entryOff);
            uint propFlags = (uint)Marshal.ReadInt32(ep, (int)Marshal.OffsetOf(typeof(EVENT_PROPERTY_INFO_ENTRY), "Flags"));
            uint nameOff = (uint)Marshal.ReadInt32(ep, (int)Marshal.OffsetOf(typeof(EVENT_PROPERTY_INFO_ENTRY), "NameOffset"));
            ushort count = (ushort)Marshal.ReadInt16(ep, (int)Marshal.OffsetOf(typeof(EVENT_PROPERTY_INFO_ENTRY), "Count"));
            ushort len = (ushort)Marshal.ReadInt16(ep, (int)Marshal.OffsetOf(typeof(EVENT_PROPERTY_INFO_ENTRY), "Length"));
            string pname = (nameOff > 0 && nameOff < sz) ? Marshal.PtrToStringUni(new IntPtr(buf.ToInt64() + nameOff)) : "";
            bool isStruct = (propFlags & 0x1u) != 0;
            bool isParamLen = (propFlags & 0x2u) != 0;
            if (string.Equals(pname, "FlipSubmitSequence", StringComparison.Ordinal)) {
              if (!isStruct && !isParamLen && (len == 4 || len == 8)) {
                offset = curOff;
                size = len;
                resolved = true;
              }
              break;
            }
            if (isStruct || isParamLen || len == 0) break;
            int elemCount = count > 0 ? (int)count : 1;
            curOff += (int)len * elemCount;
          }
        }
      } catch {
      } finally {
        if (buf != IntPtr.Zero) Marshal.FreeHGlobal(buf);
      }
      if (resolved) {
        lock (_mmioFlipSeqLayout) {
          _mmioFlipSeqLayout[cacheKey] = ((long)(uint)size << 16) | (uint)offset;
        }
      }
    }

    // PresentMon-style DXGI Present flags (user-mode ETW payload inspection, zero hooks)
    const uint DXGI_PRESENT_TEST = 0x00000001;
    const uint DXGI_PRESENT_DO_NOT_SEQUENCE = 0x00000002;

    sealed class PidTracker {
      public readonly uint Pid;
      public readonly TimestampRing[] Streams = new TimestampRing[STREAM_COUNT];
      public long LastRecvQpc = 0;
      public ulong PrimarySwapChain = 0;
      public long PrimarySwapChainLastQpc = 0;
      public ulong CandidateSwapChain = 0;
      public int CandidateCount = 0;

      public PidTracker(uint pid) {
        Pid = pid;
        for (int i = 0; i < STREAM_COUNT; i++) Streams[i] = new TimestampRing();
      }

      // Locks onto the dominant primary DXGI SwapChain per PID so secondary UI/overlay
      // swapchains never double-count FPS.
      public bool AcceptSwapChain(ulong swapChainPtr, long recvQpc, long qpcFreq) {
        if (swapChainPtr == 0) return true;
        if (PrimarySwapChain == 0 || (recvQpc - PrimarySwapChainLastQpc) > (qpcFreq * 2L)) {
          PrimarySwapChain = swapChainPtr;
          PrimarySwapChainLastQpc = recvQpc;
          CandidateSwapChain = 0;
          CandidateCount = 0;
          return true;
        }
        if (swapChainPtr == PrimarySwapChain) {
          PrimarySwapChainLastQpc = recvQpc;
          CandidateCount = 0;
          return true;
        }
        if (swapChainPtr == CandidateSwapChain) {
          CandidateCount++;
          if (CandidateCount >= 24) {
            PrimarySwapChain = swapChainPtr;
            PrimarySwapChainLastQpc = recvQpc;
            CandidateSwapChain = 0;
            CandidateCount = 0;
            return true;
          }
        } else {
          CandidateSwapChain = swapChainPtr;
          CandidateCount = 1;
        }
        return false;
      }
    }

    struct TrackerSample {
      public uint Pid;
      public string Name;
      public float Fps;
      public string Source;
      public int FrameCount;
      public long LatestTs;
      public int StreamIdx;
      public float RenderedFps;
      public bool FrameGenActive;
    }

    static readonly object _lock = new object();
    static Dictionary<uint, PidTracker> _trackers = new Dictionary<uint, PidTracker>();
    static long _qpcFreq = 0;
    static long _minGapQpc = 0;

    // Sticky target tracking preserves locked game FPS when Alt-Tabbed / out of focus
    static uint _stickyPid = 0;
    static string _stickyName = "";
    static float _lastFps = -1f;
    static string _lastSrc = "";
    static string _lastApp = "";
    static long _lastValidQpc = 0;

    // Fixed rolling Present frame-time ring buffer (1,500 samples in ms) for 1% / 0.1% Low FPS
    const int FRAMETIME_CAP = 1500;
    static readonly double[] _ftSamples = new double[FRAMETIME_CAP];
    static readonly double[] _ftSortBuf = new double[FRAMETIME_CAP];
    static int _ftHead = 0;
    static int _ftCount = 0;
    static long _ftLastTs = 0;
    static long _ftLastRecvQpc = 0;
    static uint _ftTargetPid = 0;
    static int _ftTargetStreamIdx = -1;
    static uint _ftFgPid = 0;
    static float _lastAvgFrameTimeMs = -1f;
    static float _lastFps1Low = -1f;
    static float _lastFps01Low = -1f;
    static float _lastRenderedFps = -1f;
    static bool _lastFrameGenActive = false;

    static void ResetFrameTimeRingLocked(uint targetPid, int streamIdx, uint fgPid) {
      _ftHead = 0;
      _ftCount = 0;
      _ftLastTs = 0;
      _ftLastRecvQpc = 0;
      _ftTargetPid = targetPid;
      _ftTargetStreamIdx = streamIdx;
      _ftFgPid = fgPid;
    }

    static void PushFrameTimeEventLocked(long tsEvent, long recvQpc) {
      if (tsEvent <= 0) return;
      if (_ftLastTs <= 0) {
        _ftLastTs = tsEvent;
        _ftLastRecvQpc = recvQpc;
        return;
      }
      if (tsEvent <= _ftLastTs) return;
      long tickFreq = tsEvent > 10000000000000000L ? 10000000L : _qpcFreq;
      if (tickFreq <= 0) return;
      double dtMs = ((double)(tsEvent - _ftLastTs) * 1000.0) / (double)tickFreq;
      if (dtMs < 0.01) return;
      if (dtMs > 2000.0) {
        // >2,000 ms pause (Alt-Tab / loading stall): reset cleanly so lows are never skewed
        _ftHead = 0;
        _ftCount = 0;
        _ftLastTs = tsEvent;
        _ftLastRecvQpc = recvQpc;
        return;
      }
      _ftSamples[_ftHead] = dtMs;
      _ftHead = (_ftHead + 1) % FRAMETIME_CAP;
      if (_ftCount < FRAMETIME_CAP) _ftCount++;
      _ftLastTs = tsEvent;
      _ftLastRecvQpc = recvQpc;
    }

    static void ComputeFrameTimeMetricsLocked(out float avgFrameTimeMs, out float fps1Low, out float fps01Low) {
      avgFrameTimeMs = -1f;
      fps1Low = -1f;
      fps01Low = -1f;
      if (_ftCount < 1) return;

      // Average frame time over trailing ~1.0s window (matching 1s FPS) while keeping 1,500 samples for 1%/0.1% lows
      double winSum = 0.0;
      int winCount = 0;
      for (int i = 0; i < _ftCount; i++) {
        int idx = (_ftHead - 1 - i + FRAMETIME_CAP) % FRAMETIME_CAP;
        double v = _ftSamples[idx];
        winSum += v;
        winCount++;
        if (winCount >= 2 && winSum >= 1000.0) break;
      }
      if (winCount > 0) avgFrameTimeMs = (float)(winSum / winCount);

      if (_ftCount < 100) return;

      for (int i = 0; i < _ftCount; i++) {
        _ftSortBuf[i] = _ftSamples[i];
      }

      Array.Sort(_ftSortBuf, 0, _ftCount);
      int k1 = Math.Max(1, (int)Math.Floor(_ftCount * 0.01));
      double sum1 = 0.0;
      for (int i = _ftCount - k1; i < _ftCount; i++) sum1 += _ftSortBuf[i];
      double mean1Ms = sum1 / k1;
      if (mean1Ms > 0.0) fps1Low = (float)(1000.0 / mean1Ms);

      int k01 = Math.Max(1, (int)Math.Floor(_ftCount * 0.001));
      double sum01 = 0.0;
      for (int i = _ftCount - k01; i < _ftCount; i++) sum01 += _ftSortBuf[i];
      double mean01Ms = sum01 / k01;
      if (mean01Ms > 0.0) fps01Low = (float)(1000.0 / mean01Ms);
    }

    static bool DetectBurstFrameGenLocked(float displayedFps, out float renderedFps) {
      renderedFps = -1f;
      if (displayedFps < 20f || _ftCount < 60) return false;
      int n = Math.Min(_ftCount, 300);
      double totalWindowMs = 0.0;
      for (int i = 0; i < n; i++) {
        int idx = (_ftHead - 1 - i + FRAMETIME_CAP) % FRAMETIME_CAP;
        double v = _ftSamples[idx];
        _ftSortBuf[i] = v;
        totalWindowMs += v;
      }
      if (totalWindowMs <= 0.0) return false;

      Array.Sort(_ftSortBuf, 0, n);
      double p25 = _ftSortBuf[(int)(n * 0.25)];
      double p90 = _ftSortBuf[(int)(n * 0.90)];
      if (p25 <= 0.0 || p90 < 8.0 || p90 < (p25 * 2.2)) return false;

      double split = Math.Sqrt(p25 * p90);
      int shortCount = 0;
      double shortSum = 0.0;
      int longCount = 0;
      double longSum = 0.0;
      double longSqSum = 0.0;
      for (int i = 0; i < n; i++) {
        double v = _ftSortBuf[i];
        if (v >= split) {
          longCount++;
          longSum += v;
          longSqSum += v * v;
        } else {
          shortCount++;
          shortSum += v;
        }
      }
      if (longCount < 8 || shortCount < 8) return false;

      double meanShort = shortSum / (double)shortCount;
      double meanLong = longSum / (double)longCount;
      if (meanShort <= 0.0 || meanLong < (meanShort * 2.5)) return false;

      double longFrac = (double)longCount / (double)n;
      if (longFrac < 0.13 || longFrac > 0.58) return false;

      // Require steady render-cycle cadence among long intervals so random stutter never triggers FG
      double variance = (longSqSum / (double)longCount) - (meanLong * meanLong);
      double stdLong = variance > 0.0 ? Math.Sqrt(variance) : 0.0;
      double cvLong = meanLong > 0.0 ? (stdLong / meanLong) : 1.0;
      if (cvLong > 0.35) return false;

      double rawMult = (double)n / (double)longCount;
      int matchedMult = -1;
      double bestErr = 1.0;
      for (int m = 2; m <= 6; m++) {
        double relErr = Math.Abs(rawMult - (double)m) / (double)m;
        if (relErr <= 0.12 && relErr < bestErr) {
          bestErr = relErr;
          matchedMult = m;
        }
      }
      if (matchedMult < 2) return false;

      double estRendered = ((double)longCount * 1000.0) / totalWindowMs;
      if (estRendered < 10.0 || (displayedFps - estRendered) < 8.0) return false;

      renderedFps = (float)estRendered;
      return true;
    }

    static readonly Dictionary<uint, string> _pidNames = new Dictionary<uint, string>();
    static long _lastPidPruneTicks = 0;

    [DllImport("kernel32.dll")] static extern bool QueryPerformanceFrequency(out long freq);
    [DllImport("kernel32.dll")] static extern bool QueryPerformanceCounter(out long count);

    static TRACE_PROPS_RT BuildSessionProps() {
      var p = new TRACE_PROPS_RT();
      p.Props.Wnode.BufferSize = (uint)Marshal.SizeOf(typeof(TRACE_PROPS_RT));
      p.Props.Wnode.Flags = 0x00020000; // WNODE_FLAG_TRACED_GUID
      p.Props.Wnode.ClientContext = 1;  // QPC clock
      p.Props.LogFileMode = 0x00000100; // EVENT_TRACE_REAL_TIME_MODE
      p.Props.BufferSize = 16;          // 16 KB buffers flush promptly without stalling Present timestamps
      p.Props.MinimumBuffers = 8;
      p.Props.MaximumBuffers = 32;
      p.Props.FlushTimer = 1;           // Guarantee <= 1s kernel buffer flush
      p.Props.LoggerNameOffset = (uint)Marshal.OffsetOf(typeof(TRACE_PROPS_RT), "LoggerName");
      return p;
    }

    static void OnEtwRecord(IntPtr pRec) {
      if (!_session.Active || pRec == IntPtr.Zero) return;
      uint pid = (uint)Marshal.ReadInt32(pRec, 12);
      int prov1 = Marshal.ReadInt32(pRec, 24);
      ushort eid = (ushort)Marshal.ReadInt16(pRec, 40);

      if (prov1 == DXGK_ID_1) {
        if (eid == 469) {
          if (pid <= 4) return;
          ushort ulen = (ushort)Marshal.ReadInt16(pRec, _offUserDataLen);
          IntPtr uptr = Marshal.ReadIntPtr(pRec, _offUserData);
          if (uptr == IntPtr.Zero || ulen < 16) return;
          uint pktType = unchecked((uint)Marshal.ReadInt32(uptr, 8));
          uint subSeq = unchecked((uint)Marshal.ReadInt32(uptr, 12));
          if ((pktType == 3U || pktType == 7U) && subSeq != 0U) {
            long qpc469;
            QueryPerformanceCounter(out qpc469);
            lock (_lock) {
              _pendingFlips[subSeq & FLIP_MAP_MASK] = new PendingFlipEntry {
                SubmitSeq = subSeq,
                Pid = pid,
                EnqueuedQpc = qpc469,
                Consumed = false
              };
            }
          }
          return;
        }
        if (eid == 259) {
          long tsFlip = Marshal.ReadInt64(pRec, 16);
          if (tsFlip <= 0) return;
          ushort ulen = (ushort)Marshal.ReadInt16(pRec, _offUserDataLen);
          IntPtr uptr = Marshal.ReadIntPtr(pRec, _offUserData);
          if (uptr == IntPtr.Zero) return;
          byte ver = Marshal.ReadByte(pRec, 42);
          int fOff, fSize;
          ResolveMmioFlipSeqLayout(pRec, eid, ver, out fOff, out fSize);
          if (ulen < fOff + fSize) return;
          uint hiSeq = 0U, loSeq = 0U;
          if (fSize == 8) {
            ulong flipSeq64 = unchecked((ulong)Marshal.ReadInt64(uptr, fOff));
            hiSeq = (uint)(flipSeq64 >> 32);
            loSeq = (uint)(flipSeq64 & 0xFFFFFFFFUL);
          } else {
            loSeq = unchecked((uint)Marshal.ReadInt32(uptr, fOff));
          }
          long qpc259;
          QueryPerformanceCounter(out qpc259);
          lock (_lock) {
            uint matchedPid = 0U;
            if (hiSeq != 0U) {
              int idx = (int)(hiSeq & FLIP_MAP_MASK);
              if (_pendingFlips[idx].SubmitSeq == hiSeq && !_pendingFlips[idx].Consumed &&
                  (qpc259 - _pendingFlips[idx].EnqueuedQpc) <= (_qpcFreq * 2L)) {
                matchedPid = _pendingFlips[idx].Pid;
                _pendingFlips[idx].Consumed = true;
              }
            }
            if (matchedPid == 0U && loSeq != 0U) {
              int idx = (int)(loSeq & FLIP_MAP_MASK);
              if (_pendingFlips[idx].SubmitSeq == loSeq && !_pendingFlips[idx].Consumed &&
                  (qpc259 - _pendingFlips[idx].EnqueuedQpc) <= (_qpcFreq * 2L)) {
                matchedPid = _pendingFlips[idx].Pid;
                _pendingFlips[idx].Consumed = true;
              }
            }
            if (matchedPid > 4U) {
              PidTracker ftr;
              if (!_trackers.TryGetValue(matchedPid, out ftr)) {
                ftr = new PidTracker(matchedPid);
                _trackers[matchedPid] = ftr;
              }
              ftr.Streams[5].Push(tsFlip, qpc259, _minGapQpc);
              if (qpc259 > ftr.LastRecvQpc) ftr.LastRecvQpc = qpc259;
              if (_ftTargetPid == matchedPid && _ftTargetStreamIdx == 5) {
                PushFrameTimeEventLocked(tsFlip, qpc259);
              }
            }
          }
          return;
        }
      }

      if (pid <= 4) return;

      int streamIdx = -1;
      if (prov1 == DXGI_ID_1) {
        if (eid == 42) streamIdx = 0;
        else if (eid == 55) streamIdx = 1;
      } else if (prov1 == D3D9_ID_1) {
        if (eid == 1) streamIdx = 2;
      } else if (prov1 == DXGK_ID_1) {
        if (eid == 171 || eid == 215) streamIdx = 3;
        else if (eid == 184) streamIdx = 4;
      }
      if (streamIdx < 0) return;

      long tsEvent = Marshal.ReadInt64(pRec, 16);
      if (tsEvent <= 0) return;

      // PresentMon-style user-mode DXGI payload filtering (skip no-op test/discarded presents)
      ulong swapChainPtr = 0;
      if (streamIdx == 0 || streamIdx == 1) {
        ushort userDataLen = (ushort)Marshal.ReadInt16(pRec, _offUserDataLen);
        IntPtr userDataPtr = Marshal.ReadIntPtr(pRec, _offUserData);
        int ptrSize = IntPtr.Size;
        if (userDataPtr != IntPtr.Zero && userDataLen >= (ptrSize + 4)) {
          swapChainPtr = (ptrSize == 8)
            ? unchecked((ulong)Marshal.ReadInt64(userDataPtr, 0))
            : unchecked((ulong)(uint)Marshal.ReadInt32(userDataPtr, 0));
          uint presentFlags = unchecked((uint)Marshal.ReadInt32(userDataPtr, ptrSize));
          if ((presentFlags & (DXGI_PRESENT_TEST | DXGI_PRESENT_DO_NOT_SEQUENCE)) != 0) {
            return;
          }
        }
      }

      long recvQpc;
      QueryPerformanceCounter(out recvQpc);

      lock (_lock) {
        PidTracker tr;
        if (!_trackers.TryGetValue(pid, out tr)) {
          tr = new PidTracker(pid);
          _trackers[pid] = tr;
        }
        if ((streamIdx == 0 || streamIdx == 1) && !tr.AcceptSwapChain(swapChainPtr, recvQpc, _qpcFreq)) {
          return;
        }
        tr.Streams[streamIdx].Push(tsEvent, recvQpc, _minGapQpc);
        if (recvQpc > tr.LastRecvQpc) tr.LastRecvQpc = recvQpc;
        if (_ftTargetPid != 0 && pid == _ftTargetPid && streamIdx == _ftTargetStreamIdx) {
          PushFrameTimeEventLocked(tsEvent, recvQpc);
        }
      }
    }

    public static bool IsIgnoredProcess(string name) {
      if (string.IsNullOrEmpty(name)) return true;
      string l = name.ToLowerInvariant();
      if (l.EndsWith(".exe")) l = l.Substring(0, l.Length - 4);
      return l == "dwm" || l == "explorer" || l == "shellexperiencehost" ||
             l == "startmenuexperiencehost" || l == "searchhost" ||
             l == "textinputhost" || l == "lockapp" || l == "applicationframehost" ||
             l == "runtimebroker" || l == "systemsettings" || l == "widgets" ||
             l == "widgetservice" || l == "gamebar" || l == "gamebarpresencewriter" ||
             l == "gamebarftserver" || l == "steamwebhelper" || l == "epicwebhelper" ||
             l == "nvidia overlay" || l == "nvidia share" || l == "geforce experience" ||
             l == "nvcontainer" || l == "nvdisplay.container" || l == "nvcplui" ||
             l == "rtss" || l == "rtsshooksloader64" || l == "msiafterburner" ||
             l == "creatingquick" || l == "snippingtool" || l == "screenclippinghost" ||
             l == "overwolf" || l == "overwolfbrowser" ||
             l == "wallpaper32" || l == "wallpaper64" || l == "lively" ||
             l == "rainmeter" || l == "translucenttb" || l == "msedgewebview2" ||
             l == "sharex" || l == "phoneexperiencehost" || l == "yourphone" ||
             l == "securityhealthsystray" || l == "ctfmon" ||
             l.Contains("skullneel");
    }

    sealed class WindowContext {
      public IntPtr FgWnd = IntPtr.Zero;
      public uint FgPid = 0;
      public string FgName = "";
      public string FgClass = "";
      public bool FgIsDesktopOrShell = false;
      public bool FgIsMainVisible = false;
      public readonly HashSet<uint> VisiblePids = new HashSet<uint>();
      public readonly HashSet<string> VisibleNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

      public bool HasVisibleWindow(uint pid, string procName) {
        if (pid > 4 && VisiblePids.Contains(pid)) return true;
        if (!string.IsNullOrEmpty(procName) && VisibleNames.Contains(procName)) return true;
        return false;
      }
    }

    [ThreadStatic]
    static StringBuilder _clsBuf;

    static string GetClassNameSafe(IntPtr hWnd) {
      if (hWnd == IntPtr.Zero) return "";
      try {
        if (_clsBuf == null) _clsBuf = new StringBuilder(96);
        else _clsBuf.Length = 0;
        int len = GetClassNameW(hWnd, _clsBuf, _clsBuf.Capacity);
        return len > 0 ? _clsBuf.ToString() : "";
      } catch {
        return "";
      }
    }

    static bool IsWindowCloaked(IntPtr hWnd) {
      if (hWnd == IntPtr.Zero) return true;
      try {
        int cloaked = 0;
        if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0) {
          return true;
        }
      } catch {}
      return false;
    }

    static bool IsDesktopOrShellClass(string cls) {
      if (string.IsNullOrEmpty(cls)) return false;
      return string.Equals(cls, "Progman", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(cls, "WorkerW", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(cls, "Shell_TrayWnd", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(cls, "Shell_SecondaryTrayWnd", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(cls, "NotifyIconOverflowWindow", StringComparison.OrdinalIgnoreCase) ||
             string.Equals(cls, "Windows.UI.Core.CoreWindow", StringComparison.OrdinalIgnoreCase);
    }

    static WindowContext CollectWindowContext(IntPtr fgWnd, uint fgPid, string fgName) {
      var ctx = new WindowContext();
      ctx.FgWnd = fgWnd;
      ctx.FgPid = fgPid;
      ctx.FgName = fgName ?? "";
      ctx.FgClass = GetClassNameSafe(fgWnd);
      ctx.FgIsDesktopOrShell = (fgWnd == IntPtr.Zero) || IsDesktopOrShellClass(ctx.FgClass);
      ctx.FgIsMainVisible = (fgWnd != IntPtr.Zero) && !ctx.FgIsDesktopOrShell &&
                            IsWindowVisible(fgWnd) && !IsIconic(fgWnd) && !IsWindowCloaked(fgWnd);

      bool seenProgman = false;
      try {
        EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
          if (seenProgman) return true; // Everything below Progman is behind desktop wallpaper/icons
          if (!IsWindowVisible(hWnd)) return true;

          string cls = GetClassNameSafe(hWnd);
          if (string.Equals(cls, "Progman", StringComparison.OrdinalIgnoreCase)) {
            seenProgman = true;
            return true;
          }
          if (IsOwnHudHwnd(hWnd)) return true;
          if (IsDesktopOrShellClass(cls)) return true;
          if (IsIconic(hWnd) || IsWindowCloaked(hWnd)) return true;
          if ((GetWindowLong(hWnd, GWL_EXSTYLE) & WS_EX_TOOLWINDOW) != 0) return true;

          WIN_RECT r;
          if (!GetWindowRect(hWnd, out r)) return true;
          int w = r.Right - r.Left;
          int h = r.Bottom - r.Top;
          if (w < 240 || h < 180) return true;

          uint wpid = 0;
          GetWindowThreadProcessId(hWnd, out wpid);
          if (wpid <= 4) return true;

          string pn = ResolvePidName(wpid);
          if (string.Equals(pn, "applicationframehost", StringComparison.OrdinalIgnoreCase)) {
            try {
              EnumChildWindows(hWnd, delegate(IntPtr ch, IntPtr clp) {
                uint cpid = 0;
                GetWindowThreadProcessId(ch, out cpid);
                if (cpid > 4 && cpid != wpid) {
                  string cpn = ResolvePidName(cpid);
                  if (!IsIgnoredProcess(cpn)) {
                    ctx.VisiblePids.Add(cpid);
                    if (!string.IsNullOrEmpty(cpn)) ctx.VisibleNames.Add(cpn);
                  }
                }
                return true;
              }, IntPtr.Zero);
            } catch {}
            return true;
          }

          if (!IsIgnoredProcess(pn)) {
            ctx.VisiblePids.Add(wpid);
            if (!string.IsNullOrEmpty(pn)) ctx.VisibleNames.Add(pn);
          }
          return true;
        }, IntPtr.Zero);
      } catch {}

      return ctx;
    }

    static WindowContext _lastWinCtx = null;

    public static bool IsProcessWindowVisible(uint pid, string procName) {
      WindowContext ctx = _lastWinCtx;
      if (ctx == null) return true;
      return ctx.HasVisibleWindow(pid, procName);
    }

    public static bool IsDesktopProductivityApp(string name) {
      if (string.IsNullOrEmpty(name)) return false;
      string l = name.ToLowerInvariant();
      if (l.EndsWith(".exe")) l = l.Substring(0, l.Length - 4);
      return l == "chrome" || l == "msedge" || l == "firefox" || l == "brave" ||
             l == "opera" || l == "vivaldi" || l == "arc" || l == "waterfox" ||
             l == "discord" || l == "slack" || l == "teams" || l == "ms-teams" ||
             l == "telegram" || l == "whatsapp" || l == "spotify" ||
             l == "code" || l == "cursor" || l == "antigravity" || l == "devenv" ||
             l == "windowsterminal" || l == "wt" || l == "powershell" || l == "cmd" ||
             l == "taskmgr" || l == "steam" || l == "epicgameslauncher" ||
             l == "riotclientservices" || l == "riotclientux" || l == "battle.net" ||
             l == "eadesktop" || l == "upc" || l == "galaxyclient";
    }

    static long _lastSnapTicks = 0;

    static void RefreshPidSnapshot() {
      long now = MonotonicMs();
      if (_lastSnapTicks != 0 && (now - _lastSnapTicks) < 2000) return;
      _lastSnapTicks = now;
      IntPtr snap = CreateToolhelp32Snapshot(2 /* TH32CS_SNAPPROCESS */, 0);
      if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return;
      try {
        var pe = new PROCESSENTRY32W();
        pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
        if (Process32FirstW(snap, ref pe)) {
          if (_pidNames.Count > 512) _pidNames.Clear();
          do {
            string exe = (pe.szExeFile ?? "").Trim();
            if (exe.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) {
              exe = exe.Substring(0, exe.Length - 4);
            }
            if (!string.IsNullOrEmpty(exe)) _pidNames[pe.th32ProcessID] = exe;
          } while (Process32NextW(snap, ref pe));
        }
      } catch {} finally {
        CloseHandle(snap);
      }
    }

    static string ResolvePidName(uint pid) {
      if (pid == 0) return "";
      string cached;
      if (_pidNames.TryGetValue(pid, out cached)) return cached;
      RefreshPidSnapshot();
      return _pidNames.TryGetValue(pid, out cached) ? cached : "";
    }

    static string StreamLabel(int idx) {
      if (idx == 5) return "ETW Flip";
      if (idx == 0 || idx == 1) return "ETW DXGI";
      if (idx == 2) return "ETW D3D9";
      if (idx == 3) return "ETW Vulkan/GL";
      return "ETW Present";
    }

    // Exact Present-interval FPS over a 1.0s QPC window anchored to latest Present timestamp (zero ETW flush jitter)
    static float ComputeRingFps(TimestampRing ring, long nowQpc, long maxStaleQpc, out int usedCount, out long latestTs) {
      usedCount = 0;
      latestTs = 0;
      if (ring == null || ring.Count < 2 || _qpcFreq <= 0) return -1f;
      if (ring.LastRecvQpc <= 0 || (nowQpc - ring.LastRecvQpc) > maxStaleQpc) return -1f;

      int count = ring.Count;
      int newestIdx = (ring.Head - 1 + RING_CAP) % RING_CAP;
      latestTs = ring.Ts[newestIdx];
      if (latestTs <= 0) return -1f;

      // Support both raw QPC ticks (RAW_TIMESTAMP) and 100ns FILETIME fallback automatically
      long tickFreq = latestTs > 10000000000000000L ? 10000000L : _qpcFreq;
      long winSpan = tickFreq; // Primary 1.0-second window
      long winStart = latestTs - winSpan;
      long firstTs = latestTs;
      int inWin = 1;

      for (int offset = 1; offset < count; offset++) {
        int idx = (newestIdx - offset + RING_CAP) % RING_CAP;
        long ts = ring.Ts[idx];
        if (ts < winStart) {
          // If < 3 frames fell inside 1.0s (very low FPS menu <= 2 FPS), include 1 more frame up to 2.0s span
          if (inWin < 3 && (latestTs - ts) <= (tickFreq * 2L)) {
            firstTs = ts;
            inWin++;
          }
          break;
        }
        firstTs = ts;
        inWin++;
      }

      if (inWin < 2) return -1f;
      double spanSec = (double)(latestTs - firstTs) / (double)tickFreq;
      if (spanSec < 0.04) return -1f;

      float fps = (float)((inWin - 1) / spanSec);
      if (fps < 1f || fps > 5000f) return -1f;
      usedCount = inWin;
      return fps;
    }

    static int StreamRank(int idx) {
      if (idx == 5) return 0; // ETW Flip (MMIOFlip)
      if (idx == 0) return 1; // ETW DXGI
      if (idx == 2) return 2; // ETW D3D9
      if (idx == 1) return 3; // ETW DXGI MPO
      if (idx == 3) return 4; // ETW Vulkan/GL
      return 5;               // ETW Present
    }

    static readonly int[] _streamPriority = new[] { 0, 2, 1, 3, 4 };

    static bool EvaluateTracker(PidTracker tr, string procName, long nowQpc, long maxStaleQpc, out TrackerSample sample) {
      sample = new TrackerSample();
      sample.Pid = tr.Pid;
      sample.Name = procName;

      TrackerSample apiSample = new TrackerSample();
      bool hasApi = false;

      // Pass 1: Prefer higher-priority swapchain stream with steady >= 3 frames
      for (int pass = 0; pass < 2; pass++) {
        int minFrames = pass == 0 ? 3 : 2;
        for (int s = 0; s < _streamPriority.Length; s++) {
          int si = _streamPriority[s];
          int fc;
          long latestTs;
          float fps = ComputeRingFps(tr.Streams[si], nowQpc, maxStaleQpc, out fc, out latestTs);
          if (fps >= 1f && fc >= minFrames) {
            apiSample.Pid = tr.Pid;
            apiSample.Name = procName;
            apiSample.Fps = fps;
            apiSample.FrameCount = fc;
            apiSample.LatestTs = latestTs;
            apiSample.StreamIdx = si;
            apiSample.Source = StreamLabel(si);
            hasApi = true;
            break;
          }
        }
        if (hasApi) break;
      }

      // Evaluate hardware MMIOFlip (469->259) stream for true GPU/display-paced cadence (handles DLSS-G/MFG/Reflex bursts)
      int flipFc;
      long flipLatestTs;
      float flipFps = ComputeRingFps(tr.Streams[5], nowQpc, maxStaleQpc, out flipFc, out flipLatestTs);
      if (flipFps >= 1f && flipFc >= 3) {
        bool alreadyOnFlip = (_ftTargetPid == tr.Pid && _ftTargetStreamIdx == 5);
        float minRatio = alreadyOnFlip ? 0.75f : 0.90f;
        if (!hasApi || flipFps >= (apiSample.Fps * minRatio)) {
          sample.Fps = flipFps;
          sample.FrameCount = flipFc;
          sample.LatestTs = flipLatestTs;
          sample.StreamIdx = 5;
          sample.Source = StreamLabel(5);
          if (hasApi && apiSample.Fps >= 1f && (flipFps / apiSample.Fps) >= 1.30f && (flipFps - apiSample.Fps) >= 8.0f) {
            sample.RenderedFps = apiSample.Fps;
            sample.FrameGenActive = true;
          } else {
            sample.RenderedFps = -1f;
            sample.FrameGenActive = false;
          }
          return true;
        }
      }

      if (hasApi) {
        apiSample.RenderedFps = -1f;
        apiSample.FrameGenActive = false;
        sample = apiSample;
        return true;
      }
      return false;
    }

    public static int Status { get { return _session.Status; } }

    public static void ResetAndRetry(bool enable) {
      if (_session.Status == 5 || _session.Status > 0) _session.Status = -1;
      if (enable && !_session.Active) StartSession();
    }

    public static void SetActive(bool enable) {
      if (enable == _session.Active) {
        Thread curThread = _session.TraceThread;
        if (enable && _session.Status == 0 && (curThread == null || !curThread.IsAlive)) {
          StopSession();
          StartSession();
          return;
        }
        return;
      }

      if (!enable) {
        StopSession();
        return;
      }

      // If previous attempt hit ACCESS_DENIED (5), don't tight-loop retry every tick
      if (_session.Status == 5) return;

      StartSession();
    }

    static void StartSession() {
      if (_session.Active) return;
      try {
        QueryPerformanceFrequency(out _qpcFreq);
        _minGapQpc = _qpcFreq > 0 ? Math.Max(1L, _qpcFreq / 100000L) : 100L; // ~0.01ms duplicate floor (preserves burst/FG presents)

        string activeName = SESSION_NAME;
        var p = BuildSessionProps();
        ControlTraceW(0, activeName, ref p, 1);

        p = BuildSessionProps();
        ulong h = 0;
        uint rc = StartTraceW(out h, activeName, ref p);
        if (rc == 183) {
          ControlTraceW(0, activeName, ref p, 1);
          p = BuildSessionProps();
          rc = StartTraceW(out h, activeName, ref p);
        }
        if (rc == 183) {
          // Recover cleanly if an orphaned elevated session holds the base name
          activeName = SESSION_NAME + "_" + Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture);
          p = BuildSessionProps();
          ControlTraceW(0, activeName, ref p, 1);
          p = BuildSessionProps();
          rc = StartTraceW(out h, activeName, ref p);
        }
        if (rc != 0) {
          _session.Status = (int)rc;
          return;
        }

        Guid gDxgi = DXGI_GUID;
        Guid gD3d9 = D3D9_GUID;
        Guid gDxgk = DXGK_GUID;

        uint rcDxgi = EnableTraceEx2(h, ref gDxgi, 1, 5, 0x2UL, 0UL, 0, IntPtr.Zero);
        uint rcD3d9 = EnableTraceEx2(h, ref gD3d9, 1, 5, 0x2UL, 0UL, 0, IntPtr.Zero);
        uint rcDxgk = EnableTraceEx2(h, ref gDxgk, 1, 5, 0x8000000UL, 0x8000000UL, 0, IntPtr.Zero);
        LastRcDxgi = rcDxgi;
        LastRcD3d9 = rcD3d9;
        LastRcDxgk = rcDxgk;

        if (rcDxgi != 0 && rcD3d9 != 0 && rcDxgk != 0) {
          uint firstErr = rcDxgi != 0 ? rcDxgi : (rcD3d9 != 0 ? rcD3d9 : rcDxgk);
          try {
            var stopProps = BuildSessionProps();
            ControlTraceW(h, activeName, ref stopProps, 1);
          } catch {}
          _session.Status = (int)firstErr;
          return;
        }

        lock (_lock) { _trackers.Clear(); }
        _session.BeginThread(h, activeName, OnEtwRecord, TraceThreadLoop, "SkullNeelEtwFps");
      } catch {
        _session.Status = 1;
        StopSession();
      }
    }

    static void TraceThreadLoop(int gen) {
      try {
        var lf = new EVENT_TRACE_LOGFILE();
        lf.LoggerName = _session.ActiveSessionName;
        lf.ProcessTraceMode = 0x00000100 | 0x10000000 | 0x00001000; // REAL_TIME | EVENT_RECORD | RAW_TIMESTAMP
        lf.EventRecordCallback = _session.CallbackKeepAlive;

        ulong th = OpenTraceW(ref lf);
        if (th == 0 || th == ulong.MaxValue) {
          if (_session.IsCurrentGeneration(gen)) {
            _session.Status = Marshal.GetLastWin32Error();
          }
          return;
        }
        if (!_session.IsCurrentGeneration(gen)) {
          try { CloseTrace(th); } catch {}
          return;
        }
        _session.SetOpenHandle(th);
        uint ptRc = ProcessTrace(new ulong[] { th }, 1, IntPtr.Zero, IntPtr.Zero);
        if (ptRc != 0 && _session.IsCurrentGeneration(gen) && _session.Active) {
          _session.Status = (int)ptRc;
        }
      } catch {
      } finally {
        _session.FinishTraceThread(gen, BuildSessionProps);
      }
    }

    public static void StopSession() {
      _session.StopSession(BuildSessionProps);
      lock (_lock) {
        _trackers.Clear();
        ResetFrameTimeRingLocked(0, -1, 0);
        Array.Clear(_pendingFlips, 0, _pendingFlips.Length);
      }
      _stickyPid = 0;
      _stickyName = "";
      _lastFps = -1f;
      _lastSrc = "";
      _lastApp = "";
      _lastValidQpc = 0;
      _lastAvgFrameTimeMs = -1f;
      _lastFps1Low = -1f;
      _lastFps01Low = -1f;
      _lastRenderedFps = -1f;
      _lastFrameGenActive = false;
    }

    public static void Sample(uint fgPid, out float fps, out string src, out string app) {
      float avgFt, f1, f01, rend;
      bool fgOn;
      Sample(GetForegroundWindow(), fgPid, out fps, out src, out app, out avgFt, out f1, out f01, out rend, out fgOn);
    }

    public static void Sample(IntPtr fgWnd, uint fgPid, out float fps, out string src, out string app) {
      float avgFt, f1, f01, rend;
      bool fgOn;
      Sample(fgWnd, fgPid, out fps, out src, out app, out avgFt, out f1, out f01, out rend, out fgOn);
    }

    public static void Sample(IntPtr fgWnd, uint fgPid, out float fps, out string src, out string app, out float avgFrameTimeMs, out float fps1Low, out float fps01Low) {
      float rend;
      bool fgOn;
      Sample(fgWnd, fgPid, out fps, out src, out app, out avgFrameTimeMs, out fps1Low, out fps01Low, out rend, out fgOn);
    }

    public static void Sample(IntPtr fgWnd, uint fgPid, out float fps, out string src, out string app, out float avgFrameTimeMs, out float fps1Low, out float fps01Low, out float renderedFps, out bool frameGenActive) {
      fps = -1f; src = ""; app = "";
      avgFrameTimeMs = -1f; fps1Low = -1f; fps01Low = -1f;
      renderedFps = -1f; frameGenActive = false;
      if (!_session.Active || _session.Status != 0 || _qpcFreq <= 0) return;

      long tickNow = MonotonicMs();
      if ((tickNow - _lastPidPruneTicks) > 30000) {
        _lastPidPruneTicks = tickNow;
        _pidNames.Clear();
      }
      RefreshPidSnapshot();
      string fgName = ResolvePidName(fgPid);
      WindowContext winCtx = CollectWindowContext(fgWnd, fgPid, fgName);
      _lastWinCtx = winCtx;
      SampleWithContext(winCtx, out fps, out src, out app, out avgFrameTimeMs, out fps1Low, out fps01Low, out renderedFps, out frameGenActive);
    }

    static void SampleWithContext(WindowContext winCtx, out float fps, out string src, out string app, out float avgFrameTimeMs, out float fps1Low, out float fps01Low, out float renderedFps, out bool frameGenActive) {
      fps = -1f; src = ""; app = "";
      avgFrameTimeMs = -1f; fps1Low = -1f; fps01Low = -1f;
      renderedFps = -1f; frameGenActive = false;
      if (!_session.Active || _session.Status != 0 || _qpcFreq <= 0 || winCtx == null) return;

      long nowQpc;
      QueryPerformanceCounter(out nowQpc);

      long maxStaleQpc = (long)(_qpcFreq * 2.2);
      long pruneAgeQpc = _qpcFreq * 12L;

      uint fgPid = winCtx.FgPid;
      string fgName = winCtx.FgName;

      // Collect candidate PIDs under _lock, then resolve names/windows OUTSIDE _lock so CreateToolhelp32Snapshot never stalls ETW ingestion
      var candidatePids = new List<uint>();
      lock (_lock) {
        if (_trackers.Count > 32) {
          var stalePids = new List<uint>();
          foreach (KeyValuePair<uint, PidTracker> kv in _trackers) {
            if ((nowQpc - kv.Value.LastRecvQpc) > pruneAgeQpc) stalePids.Add(kv.Key);
          }
          for (int i = 0; i < stalePids.Count; i++) _trackers.Remove(stalePids[i]);
        }

        foreach (KeyValuePair<uint, PidTracker> kv in _trackers) {
          if ((nowQpc - kv.Value.LastRecvQpc) <= maxStaleQpc) {
            candidatePids.Add(kv.Key);
          }
        }
      }

      var resolvedCandidates = new List<KeyValuePair<uint, string>>();
      for (int i = 0; i < candidatePids.Count; i++) {
        uint pid = candidatePids[i];
        string pn = ResolvePidName(pid);
        if (IsIgnoredProcess(pn)) continue;
        // Only track apps/games that currently have a real visible, unminimized, uncloaked main window above Desktop
        if (!winCtx.HasVisibleWindow(pid, pn)) continue;
        resolvedCandidates.Add(new KeyValuePair<uint, string>(pid, pn));
      }

      var liveList = new List<TrackerSample>();
      lock (_lock) {
        for (int i = 0; i < resolvedCandidates.Count; i++) {
          PidTracker tr;
          if (_trackers.TryGetValue(resolvedCandidates[i].Key, out tr)) {
            TrackerSample smp;
            if (EvaluateTracker(tr, resolvedCandidates[i].Value, nowQpc, maxStaleQpc, out smp)) {
              liveList.Add(smp);
            }
          }
        }
      }

      // Identify sticky game, active foreground main window, and best unminimized game window
      TrackerSample stickySmp = new TrackerSample();
      bool hasSticky = false;
      TrackerSample fgSmp = new TrackerSample();
      bool hasFg = false;
      TrackerSample bestGameSmp = new TrackerSample();
      bool hasBestGame = false;

      for (int i = 0; i < liveList.Count; i++) {
        TrackerSample s = liveList[i];
        bool isUtil = IsDesktopProductivityApp(s.Name);

        if (_stickyPid > 4 && (s.Pid == _stickyPid || (!string.IsNullOrEmpty(_stickyName) && string.Equals(s.Name, _stickyName, StringComparison.OrdinalIgnoreCase)))) {
          if (!hasSticky || s.Pid == _stickyPid || s.FrameCount > stickySmp.FrameCount) {
            stickySmp = s;
            hasSticky = true;
          }
        }

        if (!winCtx.FgIsDesktopOrShell && winCtx.FgIsMainVisible && fgPid > 4 &&
            (s.Pid == fgPid || (!string.IsNullOrEmpty(fgName) && !IsIgnoredProcess(fgName) && string.Equals(s.Name, fgName, StringComparison.OrdinalIgnoreCase)))) {
          if (!hasFg || s.Pid == fgPid || s.FrameCount > fgSmp.FrameCount) {
            fgSmp = s;
            hasFg = true;
          }
        }

        if (!isUtil && s.FrameCount >= 4) {
          int sr = StreamRank(s.StreamIdx);
          int br = hasBestGame ? StreamRank(bestGameSmp.StreamIdx) : 99;
          if (!hasBestGame || sr < br || (sr == br && s.FrameCount > bestGameSmp.FrameCount)) {
            bestGameSmp = s;
            hasBestGame = true;
          }
        }
      }

      // Check if previous sticky game still has a visible unminimized window (e.g., short loading stall vs minimized/closed)
      bool stickyWindowStillVisible = _stickyPid > 4 && winCtx.HasVisibleWindow(_stickyPid, _stickyName);
      if (!stickyWindowStillVisible) {
        _stickyPid = 0;
        _stickyName = "";
      }

      TrackerSample chosen = new TrackerSample();
      bool hasChosen = false;

      if (hasSticky) {
        // Only switch off active unminimized game lock if user focused a DIFFERENT active non-utility 3D game
        if (hasFg && fgSmp.Pid != stickySmp.Pid && !IsDesktopProductivityApp(fgSmp.Name) && fgSmp.FrameCount >= 4) {
          chosen = fgSmp;
          hasChosen = true;
          _stickyPid = fgSmp.Pid;
          _stickyName = fgSmp.Name;
        } else {
          chosen = stickySmp;
          hasChosen = true;
          _stickyPid = stickySmp.Pid;
          _stickyName = stickySmp.Name;
        }
      } else {
        if (hasFg && !IsDesktopProductivityApp(fgSmp.Name) && fgSmp.FrameCount >= 4) {
          // Dedicated game/3D app in focus
          chosen = fgSmp;
          hasChosen = true;
          _stickyPid = fgSmp.Pid;
          _stickyName = fgSmp.Name;
        } else if (hasBestGame) {
          // Visible unminimized main game rendering on screen while out-of-focus (e.g., Start/Taskbar/2nd window)
          chosen = bestGameSmp;
          hasChosen = true;
          _stickyPid = bestGameSmp.Pid;
          _stickyName = bestGameSmp.Name;
        } else if (hasFg && fgSmp.FrameCount >= 18) {
          // Active foreground browser/video/3D viewport sustaining smooth >=18 FPS playback (never idle/scroll spikes, never desktop)
          chosen = fgSmp;
          hasChosen = true;
        }
      }

      if (hasChosen && chosen.Fps >= 1f) {
        // Apply light micro-jitter damping (< 4% noise when steady) without lagging real FPS shifts
        // Report exact instantaneous PresentMon-style rolling FPS without sluggish EMA lag
        float outFps = chosen.Fps;

        lock (_lock) {
          bool fgChanged = fgPid != 0 && _ftFgPid != 0 && fgPid != _ftFgPid;
          bool targetChanged = chosen.Pid != _ftTargetPid || chosen.StreamIdx != _ftTargetStreamIdx;
          bool pausedOver2s = _ftLastRecvQpc > 0 && (nowQpc - _ftLastRecvQpc) > (_qpcFreq * 2L);
          if (fgChanged || targetChanged || pausedOver2s) {
            uint nextFg = fgPid != 0 ? fgPid : _ftFgPid;
            ResetFrameTimeRingLocked(chosen.Pid, chosen.StreamIdx, nextFg);
            PidTracker chosenTr;
            if (_trackers.TryGetValue(chosen.Pid, out chosenTr) && chosen.StreamIdx >= 0 && chosen.StreamIdx < STREAM_COUNT) {
              TimestampRing r = chosenTr.Streams[chosen.StreamIdx];
              if (r.Count > 0) {
                int start = (r.Head - r.Count + RING_CAP) % RING_CAP;
                for (int i = 0; i < r.Count; i++) {
                  PushFrameTimeEventLocked(r.Ts[(start + i) % RING_CAP], r.LastRecvQpc);
                }
              }
            }
          } else if (fgPid != 0 && _ftFgPid == 0) {
            _ftFgPid = fgPid;
          }
          ComputeFrameTimeMetricsLocked(out avgFrameTimeMs, out fps1Low, out fps01Low);
          if (chosen.FrameGenActive && chosen.RenderedFps >= 1f) {
            renderedFps = chosen.RenderedFps;
            frameGenActive = true;
          } else {
            float burstRend;
            if (DetectBurstFrameGenLocked(outFps, out burstRend)) {
              renderedFps = burstRend;
              frameGenActive = true;
            }
          }
          if (frameGenActive && renderedFps >= 1f) {
            avgFrameTimeMs = 1000.0f / renderedFps;
          }
        }

        _lastFps = outFps;
        _lastSrc = chosen.Source;
        _lastApp = chosen.Name;
        _lastValidQpc = nowQpc;
        _lastAvgFrameTimeMs = avgFrameTimeMs;
        _lastFps1Low = fps1Low;
        _lastFps01Low = fps01Low;
        _lastRenderedFps = renderedFps;
        _lastFrameGenActive = frameGenActive;
        fps = outFps;
        src = chosen.Source;
        app = chosen.Name;
        return;
      }

      // Only hold across short loading frames if that sticky main window is STILL visible & unminimized;
      // If user minimized to Desktop or closed the app/game, clear to idle (--) immediately!
      if (_lastFps > 0f && stickyWindowStillVisible && (nowQpc - _lastValidQpc) < (_qpcFreq * 2L)) {
        lock (_lock) {
          if (fgPid != 0 && _ftFgPid != 0 && fgPid != _ftFgPid) {
            ResetFrameTimeRingLocked(0, -1, fgPid);
            _lastAvgFrameTimeMs = -1f;
            _lastFps1Low = -1f;
            _lastFps01Low = -1f;
            _lastRenderedFps = -1f;
            _lastFrameGenActive = false;
          }
        }
        fps = _lastFps;
        src = _lastSrc;
        app = _lastApp;
        avgFrameTimeMs = _lastAvgFrameTimeMs;
        fps1Low = _lastFps1Low;
        fps01Low = _lastFps01Low;
        renderedFps = _lastRenderedFps;
        frameGenActive = _lastFrameGenActive;
      } else {
        lock (_lock) {
          ResetFrameTimeRingLocked(0, -1, fgPid);
        }
        _lastFps = -1f;
        _lastSrc = "";
        _lastApp = "";
        _lastAvgFrameTimeMs = -1f;
        _lastFps1Low = -1f;
        _lastFps01Low = -1f;
        _lastRenderedFps = -1f;
        _lastFrameGenActive = false;
      }
    }
  }

  // ── Opt-In User-Mode Windows ETW Per-App Bandwidth Tracker ────────────────
  static class EtwAppBwTracker {
    static readonly Guid KERNEL_NET_GUID = new Guid("7dd42a49-5329-4832-8dfd-43d979153a88");
    const int KERNEL_NET_ID_1 = 0x7dd42a49;
    const string SESSION_NAME = "SkullNeelAppBwTrace";
    static readonly EtwSessionState _session = new EtwSessionState(SESSION_NAME);

    static readonly int _offUserDataLen = (int)Marshal.OffsetOf(typeof(EVENT_RECORD), "UserDataLength");
    static readonly int _offUserData = (int)Marshal.OffsetOf(typeof(EVENT_RECORD), "UserData");

    sealed class AppTrafficEntry {
      public uint Pid;
      public ulong IntervalRx;
      public ulong IntervalTx;
      public ulong SessionRx;
      public ulong SessionTx;
      public long LastSeenTick;
    }

    sealed class CachedProcName {
      public string Name;
      public long CachedTick;
    }

    struct AppSampleRow {
      public uint Pid;
      public long RxBps;
      public long TxBps;
      public ulong SessionRx;
      public ulong SessionTx;
    }

    static readonly object _lock = new object();
    static readonly Dictionary<uint, AppTrafficEntry> _counters = new Dictionary<uint, AppTrafficEntry>();
    static readonly Dictionary<uint, CachedProcName> _nameCache = new Dictionary<uint, CachedProcName>();
    static long _lastSampleQpc = 0;
    static long _qpcFreq = 0;

    [DllImport("kernel32.dll")] static extern bool QueryPerformanceFrequency(out long freq);

    static TRACE_PROPS_RT BuildSessionProps() {
      var p = new TRACE_PROPS_RT();
      p.Props.Wnode.BufferSize = (uint)Marshal.SizeOf(typeof(TRACE_PROPS_RT));
      p.Props.Wnode.Flags = 0x00020000; // WNODE_FLAG_TRACED_GUID
      p.Props.Wnode.ClientContext = 1;  // QPC clock
      p.Props.LogFileMode = 0x00000100; // EVENT_TRACE_REAL_TIME_MODE
      p.Props.BufferSize = 32;          // 32 KB buffers
      p.Props.MinimumBuffers = 8;
      p.Props.MaximumBuffers = 32;
      p.Props.FlushTimer = 1;           // Guarantee <= 1s flush
      p.Props.LoggerNameOffset = (uint)Marshal.OffsetOf(typeof(TRACE_PROPS_RT), "LoggerName");
      return p;
    }

    static void OnNetEtwRecord(IntPtr pRec) {
      if (!_session.Active || pRec == IntPtr.Zero) return;
      int prov1 = Marshal.ReadInt32(pRec, 24);
      if (prov1 != KERNEL_NET_ID_1) return;

      ushort eid = (ushort)Marshal.ReadInt16(pRec, 40);
      bool isTx = (eid == 10 || eid == 26 || eid == 42 || eid == 58);
      bool isRx = (eid == 11 || eid == 27 || eid == 43 || eid == 59);
      if (!isTx && !isRx) return;

      ushort userDataLen = (ushort)Marshal.ReadInt16(pRec, _offUserDataLen);
      IntPtr userData = Marshal.ReadIntPtr(pRec, _offUserData);
      if (userData == IntPtr.Zero || userDataLen < 8) return;

      uint pid = unchecked((uint)Marshal.ReadInt32(userData, 0));
      uint byteCount = unchecked((uint)Marshal.ReadInt32(userData, 4));
      if (pid == 0 || pid == uint.MaxValue) {
        int hdrPid = Marshal.ReadInt32(pRec, 12);
        pid = hdrPid >= 0 ? (uint)hdrPid : 0U;
      }
      if (pid == 0 || byteCount == 0 || byteCount > 67108864U) return;

      long tickNow = MonotonicMs();
      lock (_lock) {
        AppTrafficEntry entry;
        if (!_counters.TryGetValue(pid, out entry)) {
          if (_counters.Count >= 512) {
            uint evictPid = 0;
            ulong minTotal = ulong.MaxValue;
            foreach (KeyValuePair<uint, AppTrafficEntry> kv in _counters) {
              if (kv.Value.IntervalRx == 0 && kv.Value.IntervalTx == 0) {
                ulong tot = kv.Value.SessionRx + kv.Value.SessionTx;
                if (tot < minTotal) {
                  minTotal = tot;
                  evictPid = kv.Key;
                }
              }
            }
            if (evictPid != 0) _counters.Remove(evictPid);
          }
          entry = new AppTrafficEntry { Pid = pid };
          _counters[pid] = entry;
        }
        if (isRx) {
          entry.IntervalRx += byteCount;
          entry.SessionRx += byteCount;
        } else {
          entry.IntervalTx += byteCount;
          entry.SessionTx += byteCount;
        }
        entry.LastSeenTick = tickNow;
      }
    }

    static string SanitizeName(string raw) {
      if (string.IsNullOrWhiteSpace(raw)) return "Unknown";
      return raw.Trim().Replace("|", "_").Replace(":", "_").Replace(";", "_").Replace("\r", "").Replace("\n", "");
    }

    static string ResolveProcessNameCached(uint pid) {
      if (pid == 4) return "System";
      long now = MonotonicMs();
      CachedProcName cached;
      if (_nameCache.TryGetValue(pid, out cached) && (now - cached.CachedTick) < 15000) {
        return cached.Name;
      }

      string resolved = "";
      // Strictly least-privilege query handle: PROCESS_QUERY_LIMITED_INFORMATION (0x1000)
      IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
      if (hProc != IntPtr.Zero) {
        try {
          var sb = new StringBuilder(512);
          uint cap = (uint)sb.Capacity;
          if (QueryFullProcessImageNameW(hProc, 0, sb, ref cap) && cap > 0) {
            resolved = Path.GetFileName(sb.ToString());
          }
        } catch {
        } finally {
          CloseHandle(hProc);
        }
      }

      if (string.IsNullOrWhiteSpace(resolved)) {
        resolved = cached != null ? cached.Name : ("PID " + pid.ToString(CultureInfo.InvariantCulture));
      } else {
        resolved = SanitizeName(resolved);
      }

      if (_nameCache.Count > 1024) _nameCache.Clear();
      _nameCache[pid] = new CachedProcName { Name = resolved, CachedTick = now };
      return resolved;
    }

    public static void ResetAndRetry(bool enable) {
      if (_session.Status == 5 || _session.Status > 0) _session.Status = -1;
      if (enable && !_session.Active) StartSession();
    }

    public static void SetActive(bool enable) {
      if (enable == _session.Active) {
        Thread curThread = _session.TraceThread;
        if (enable && _session.Status == 0 && (curThread == null || !curThread.IsAlive)) {
          StopSession();
          StartSession();
          return;
        }
        return;
      }
      if (!enable) {
        StopSession();
        return;
      }
      if (_session.Status == 5) return;
      StartSession();
    }

    static void StartSession() {
      if (_session.Active) return;
      try {
        QueryPerformanceFrequency(out _qpcFreq);
        _lastSampleQpc = Stopwatch.GetTimestamp();
        string activeName = SESSION_NAME;
        var p = BuildSessionProps();
        ControlTraceW(0, activeName, ref p, 1);

        p = BuildSessionProps();
        ulong h = 0;
        uint rc = StartTraceW(out h, activeName, ref p);
        if (rc == 183) {
          ControlTraceW(0, activeName, ref p, 1);
          p = BuildSessionProps();
          rc = StartTraceW(out h, activeName, ref p);
        }
        if (rc == 183) {
          activeName = SESSION_NAME + "_" + Process.GetCurrentProcess().Id.ToString(CultureInfo.InvariantCulture);
          p = BuildSessionProps();
          ControlTraceW(0, activeName, ref p, 1);
          p = BuildSessionProps();
          rc = StartTraceW(out h, activeName, ref p);
        }
        if (rc != 0) {
          _session.Status = (int)rc;
          return;
        }

        Guid gNet = KERNEL_NET_GUID;
        uint rcEnable = EnableTraceEx2(h, ref gNet, 1, 4 /* Informational */, 0x30UL /* IPv4 | IPv6 */, 0UL, 0, IntPtr.Zero);
        if (rcEnable != 0) {
          try {
            var stopProps = BuildSessionProps();
            ControlTraceW(h, activeName, ref stopProps, 1);
          } catch {}
          _session.Status = (int)rcEnable;
          return;
        }

        lock (_lock) { _counters.Clear(); }
        _nameCache.Clear();
        _session.BeginThread(h, activeName, OnNetEtwRecord, TraceThreadLoop, "SkullNeelEtwAppBw");
      } catch {
        _session.Status = 1;
        StopSession();
      }
    }

    static void TraceThreadLoop(int gen) {
      try {
        var lf = new EVENT_TRACE_LOGFILE();
        lf.LoggerName = _session.ActiveSessionName;
        lf.ProcessTraceMode = 0x00000100 | 0x10000000 | 0x00001000;
        lf.EventRecordCallback = _session.CallbackKeepAlive;

        ulong th = OpenTraceW(ref lf);
        if (th == 0 || th == ulong.MaxValue) {
          if (_session.IsCurrentGeneration(gen)) {
            _session.Status = Marshal.GetLastWin32Error();
          }
          return;
        }
        if (!_session.IsCurrentGeneration(gen)) {
          try { CloseTrace(th); } catch {}
          return;
        }
        _session.SetOpenHandle(th);
        uint ptRc = ProcessTrace(new ulong[] { th }, 1, IntPtr.Zero, IntPtr.Zero);
        if (ptRc != 0 && _session.IsCurrentGeneration(gen) && _session.Active) {
          _session.Status = (int)ptRc;
        }
      } catch {
      } finally {
        _session.FinishTraceThread(gen, BuildSessionProps);
      }
    }

    public static void StopSession() {
      _session.StopSession(BuildSessionProps);
      lock (_lock) { _counters.Clear(); }
      _nameCache.Clear();
      _lastSampleQpc = 0;
    }

    public static string SampleAndBuildLine() {
      if (_session.Status == 5 || _session.Status > 0) {
        return "APPBW|" + _session.Status.ToString(CultureInfo.InvariantCulture) + "|";
      }
      if (!_session.Active) {
        return "APPBW|-1|";
      }

      long nowQpc = Stopwatch.GetTimestamp();
      long nowTick = MonotonicMs();
      double freq = Stopwatch.Frequency > 0 ? (double)Stopwatch.Frequency : 10000000.0;
      double dtSec = _lastSampleQpc > 0 ? ((double)(nowQpc - _lastSampleQpc) / freq) : 1.0;
      if (dtSec < 0.25) dtSec = 0.25;
      _lastSampleQpc = nowQpc;

      var rows = new List<AppSampleRow>();
      var staleCandidates = new List<uint>();
      lock (_lock) {
        foreach (KeyValuePair<uint, AppTrafficEntry> kv in _counters) {
          AppTrafficEntry e = kv.Value;
          if (e.IntervalRx == 0 && e.IntervalTx == 0 && (nowTick - e.LastSeenTick) > 60000) {
            staleCandidates.Add(kv.Key);
          }
          if (e.IntervalRx == 0 && e.IntervalTx == 0 && e.SessionRx == 0 && e.SessionTx == 0) continue;
          long rxBps = (long)Math.Round((double)e.IntervalRx / dtSec);
          long txBps = (long)Math.Round((double)e.IntervalTx / dtSec);
          e.IntervalRx = 0;
          e.IntervalTx = 0;
          rows.Add(new AppSampleRow {
            Pid = e.Pid,
            RxBps = rxBps,
            TxBps = txBps,
            SessionRx = e.SessionRx,
            SessionTx = e.SessionTx
          });
        }
      }

      // Prune exited PIDs outside _lock so stale AppTrafficEntry entries never accumulate unboundedly
      if (staleCandidates.Count > 0) {
        var exitedPids = new List<uint>();
        for (int i = 0; i < staleCandidates.Count; i++) {
          uint pid = staleCandidates[i];
          if (pid <= 4) continue;
          IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
          if (hProc == IntPtr.Zero) {
            exitedPids.Add(pid);
          } else {
            CloseHandle(hProc);
          }
        }
        if (exitedPids.Count > 0) {
          lock (_lock) {
            for (int i = 0; i < exitedPids.Count; i++) {
              uint pid = exitedPids[i];
              AppTrafficEntry entry;
              if (_counters.TryGetValue(pid, out entry) && entry.IntervalRx == 0 && entry.IntervalTx == 0) {
                _counters.Remove(pid);
              }
              _nameCache.Remove(pid);
            }
          }
        }
      }

      rows.Sort(delegate(AppSampleRow a, AppSampleRow b) {
        long rateA = a.RxBps + a.TxBps;
        long rateB = b.RxBps + b.TxBps;
        int cmp = rateB.CompareTo(rateA);
        if (cmp != 0) return cmp;
        ulong totA = a.SessionRx + a.SessionTx;
        ulong totB = b.SessionRx + b.SessionTx;
        return totB.CompareTo(totA);
      });

      int limit = Math.Min(20, rows.Count);
      if (limit == 0) return "APPBW|0|";

      var sb = new StringBuilder("APPBW|0|", 512);
      for (int i = 0; i < limit; i++) {
        if (i > 0) sb.Append(';');
        AppSampleRow r = rows[i];
        string name = ResolveProcessNameCached(r.Pid);
        sb.Append(r.Pid.ToString(CultureInfo.InvariantCulture));
        sb.Append(':');
        sb.Append(name);
        sb.Append(':');
        sb.Append(r.RxBps.ToString(CultureInfo.InvariantCulture));
        sb.Append(':');
        sb.Append(r.TxBps.ToString(CultureInfo.InvariantCulture));
        sb.Append(':');
        sb.Append(r.SessionRx.ToString(CultureInfo.InvariantCulture));
        sb.Append(':');
        sb.Append(r.SessionTx.ToString(CultureInfo.InvariantCulture));
      }
      return sb.ToString();
    }
  }

  // ── Standalone Native Helpers ─────────────────────────────────────────────
  static string GetWmiGpuNameFallback() {
    if (_wmiGpuAttempted) return _wmiGpuName;
    _wmiGpuAttempted = true;
    try {
      string firstValid = "";
      using (var searcher = new ManagementObjectSearcher(@"root\CIMV2", "SELECT Name FROM Win32_VideoController"))
      using (var results = searcher.Get()) {
        foreach (ManagementBaseObject obj in results) {
          using (obj) {
            string n = (obj["Name"] as string ?? "").Trim();
            if (string.IsNullOrEmpty(n)) continue;
            string u = n.ToUpperInvariant();
            if (u.Contains("MICROSOFT BASIC")) continue;
            if (string.IsNullOrEmpty(firstValid)) firstValid = n;
            if (!u.Contains("INTEL(R) UHD") && !u.Contains("INTEL(R) IRIS") && u != "AMD RADEON(TM) GRAPHICS") {
              _wmiGpuName = n;
              return _wmiGpuName;
            }
          }
        }
      }
      _wmiGpuName = firstValid;
    } catch {}
    return _wmiGpuName;
  }

  static ulong FtToU64(FILETIME ft) {
    return ((ulong)ft.dwHighDateTime << 32) | ft.dwLowDateTime;
  }

  static float SampleOsCpuUsage() {
    FILETIME idle, kernel, user;
    if (!GetSystemTimes(out idle, out kernel, out user)) return -1f;
    ulong i = FtToU64(idle);
    ulong k = FtToU64(kernel);
    ulong u = FtToU64(user);
    if (!_hasPrevCpu) {
      _prevIdle = i; _prevKernel = k; _prevUser = u;
      _hasPrevCpu = true;
      return -1f;
    }
    ulong di = i >= _prevIdle ? (i - _prevIdle) : 0;
    ulong dk = k >= _prevKernel ? (k - _prevKernel) : 0;
    ulong du = u >= _prevUser ? (u - _prevUser) : 0;
    _prevIdle = i; _prevKernel = k; _prevUser = u;
    ulong total = dk + du;
    if (total == 0) return -1f;
    float pct = (float)((total - di) * 100.0 / total);
    if (pct < 0f) pct = 0f;
    if (pct > 100f) pct = 100f;
    return pct;
  }

  static IntPtr LoadTrustedSystemOrProgramDll(string sysDllName, string programFilesSubPath) {
    try {
      string sysDir = Environment.SystemDirectory;
      if (!string.IsNullOrEmpty(sysDir)) {
        string sysCandidate = Path.Combine(sysDir, sysDllName);
        if (File.Exists(sysCandidate)) {
          IntPtr h = LoadLibraryEx(sysCandidate, IntPtr.Zero, LOAD_LIBRARY_SEARCH_SYSTEM32);
          if (h != IntPtr.Zero) return h;
        }
      }
      if (!string.IsNullOrEmpty(programFilesSubPath)) {
        string progDir = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if (!string.IsNullOrEmpty(progDir)) {
          string progCandidate = Path.Combine(progDir, programFilesSubPath);
          if (File.Exists(progCandidate)) {
            IntPtr h = LoadLibraryEx(progCandidate, IntPtr.Zero, LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
            if (h != IntPtr.Zero) return h;
          }
        }
      }
    } catch {}
    return IntPtr.Zero;
  }

  static void EnsureNvmlInitialized() {
    if (_nvmlAttempted) return;
    _nvmlAttempted = true;
    try {
      // Strictly load nvml.dll from System32 or verified Program Files\NVIDIA Corporation\NVSMI (zero CWD search-order hijack)
      _nvmlLib = LoadTrustedSystemOrProgramDll("nvml.dll", Path.Combine("NVIDIA Corporation", "NVSMI", "nvml.dll"));
      if (_nvmlLib == IntPtr.Zero) return;

      IntPtr pInit = GetProcAddress(_nvmlLib, "nvmlInit_v2");
      if (pInit == IntPtr.Zero) pInit = GetProcAddress(_nvmlLib, "nvmlInit");
      IntPtr pShut = GetProcAddress(_nvmlLib, "nvmlShutdown");
      IntPtr pCnt = GetProcAddress(_nvmlLib, "nvmlDeviceGetCount_v2");
      IntPtr pHnd = GetProcAddress(_nvmlLib, "nvmlDeviceGetHandleByIndex_v2");
      IntPtr pName = GetProcAddress(_nvmlLib, "nvmlDeviceGetName");
      IntPtr pUtil = GetProcAddress(_nvmlLib, "nvmlDeviceGetUtilizationRates");
      IntPtr pTemp = GetProcAddress(_nvmlLib, "nvmlDeviceGetTemperature");

      if (pInit == IntPtr.Zero || pUtil == IntPtr.Zero || pTemp == IntPtr.Zero || pHnd == IntPtr.Zero) {
        FreeLibrary(_nvmlLib); _nvmlLib = IntPtr.Zero; return;
      }

      var fnInit = (NvmlInitDel)Marshal.GetDelegateForFunctionPointer(pInit, typeof(NvmlInitDel));
      if (fnInit() != 0) { FreeLibrary(_nvmlLib); _nvmlLib = IntPtr.Zero; return; }
      if (pShut != IntPtr.Zero) _nvmlShutdown = (NvmlShutdownDel)Marshal.GetDelegateForFunctionPointer(pShut, typeof(NvmlShutdownDel));

      uint devCount = 1;
      if (pCnt != IntPtr.Zero) {
        var fnCnt = (NvmlDeviceGetCountDel)Marshal.GetDelegateForFunctionPointer(pCnt, typeof(NvmlDeviceGetCountDel));
        if (fnCnt(out devCount) != 0 || devCount == 0) devCount = 0;
      }
      if (devCount == 0) { ShutdownNvml(); return; }
      if (devCount > 8) devCount = 8;

      var fnHnd = (NvmlDeviceGetHandleDel)Marshal.GetDelegateForFunctionPointer(pHnd, typeof(NvmlDeviceGetHandleDel));
      NvmlDeviceGetNameDel fnName = pName != IntPtr.Zero
        ? (NvmlDeviceGetNameDel)Marshal.GetDelegateForFunctionPointer(pName, typeof(NvmlDeviceGetNameDel))
        : null;

      _nvmlDevices.Clear();
      _nvmlGpuNames.Clear();
      for (uint idx = 0; idx < devCount; idx++) {
        IntPtr dev;
        if (fnHnd(idx, out dev) == 0 && dev != IntPtr.Zero) {
          _nvmlDevices.Add(dev);
          string dName = "";
          if (fnName != null) {
            var sb = new StringBuilder(96);
            if (fnName(dev, sb, 96) == 0) dName = sb.ToString().Trim();
          }
          _nvmlGpuNames.Add(dName);
        }
      }
      if (_nvmlDevices.Count == 0) { ShutdownNvml(); return; }
      _nvmlGpuName = _nvmlGpuNames[0];

      _nvmlGetUtil = (NvmlDeviceGetUtilDel)Marshal.GetDelegateForFunctionPointer(pUtil, typeof(NvmlDeviceGetUtilDel));
      _nvmlGetTemp = (NvmlDeviceGetTempDel)Marshal.GetDelegateForFunctionPointer(pTemp, typeof(NvmlDeviceGetTempDel));
      _nvmlReady = true;
    } catch {
      ShutdownNvml();
    }
  }

  static void ShutdownNvml() {
    try { if (_nvmlReady && _nvmlShutdown != null) _nvmlShutdown(); } catch {}
    _nvmlReady = false;
    _nvmlDevices.Clear();
    _nvmlGpuNames.Clear();
    if (_nvmlLib != IntPtr.Zero) {
      try { FreeLibrary(_nvmlLib); } catch {}
      _nvmlLib = IntPtr.Zero;
    }
  }

  static void ReadNvmlThrottled(out float gpuUsage, out float gpuTemp, out string gpuName) {
    EnsureNvmlInitialized();
    gpuName = _nvmlGpuName;
    if (!_nvmlReady || _nvmlDevices.Count == 0) { gpuUsage = -1f; gpuTemp = -1f; return; }

    long nowMs = MonotonicMs();
    if (_lastNvmlPollMs != 0 && (nowMs - _lastNvmlPollMs) < 850) {
      gpuUsage = _cachedNvmlUsage; gpuTemp = _cachedNvmlTemp; return;
    }
    _lastNvmlPollMs = nowMs;

    try {
      // Multi-GPU selection: inspect all NVIDIA GPUs and select the most active discrete adapter
      float bestU = -1f;
      float bestT = -1f;
      string bestName = _nvmlGpuName;
      for (int i = 0; i < _nvmlDevices.Count; i++) {
        IntPtr dev = _nvmlDevices[i];
        float u = -1f;
        float t = -1f;
        NvmlUtilization util;
        if (_nvmlGetUtil(dev, out util) == 0 && util.gpu <= 100) {
          u = (float)util.gpu;
        }
        uint tempVal;
        if (_nvmlGetTemp(dev, 0, out tempVal) == 0 && tempVal > 0 && tempVal < 150) {
          t = (float)tempVal;
        }
        if (i == 0 || u > bestU || (bestU <= 0f && t > bestT)) {
          bestU = u;
          bestT = t;
          if (i < _nvmlGpuNames.Count && !string.IsNullOrEmpty(_nvmlGpuNames[i])) {
            bestName = _nvmlGpuNames[i];
          }
        }
      }
      _cachedNvmlUsage = bestU;
      _cachedNvmlTemp = bestT;
      _nvmlGpuName = bestName;
      gpuName = bestName;
    } catch {}

    gpuUsage = _cachedNvmlUsage;
    gpuTemp = _cachedNvmlTemp;
  }

  static IntPtr AdlAllocMemory(int size) {
    return Marshal.AllocHGlobal(size);
  }

  static void EnsureAmdAdlInitialized() {
    if (_adlAttempted) return;
    _adlAttempted = true;
    try {
      _adlLib = LoadTrustedSystemOrProgramDll("atiadlxx.dll", null);
      if (_adlLib == IntPtr.Zero) return;

      IntPtr pCreate = GetProcAddress(_adlLib, "ADL2_Main_Control_Create");
      IntPtr pDestroy = GetProcAddress(_adlLib, "ADL2_Main_Control_Destroy");
      IntPtr pCount = GetProcAddress(_adlLib, "ADL2_Adapter_NumberOfAdapters_Get");
      IntPtr pTemp5 = GetProcAddress(_adlLib, "ADL2_Overdrive5_Temperature_Get");
      IntPtr pTempN = GetProcAddress(_adlLib, "ADL2_OverdriveN_Temperature_Get");
      IntPtr pAct5 = GetProcAddress(_adlLib, "ADL2_Overdrive5_CurrentActivity_Get");

      if (pCreate == IntPtr.Zero || pCount == IntPtr.Zero || (pTemp5 == IntPtr.Zero && pTempN == IntPtr.Zero)) {
        ShutdownAmdAdl();
        return;
      }

      _adlMallocKeepAlive = new AdlMainMallocCallback(AdlAllocMemory);
      var fnCreate = (Adl2MainControlCreateDel)Marshal.GetDelegateForFunctionPointer(pCreate, typeof(Adl2MainControlCreateDel));
      if (fnCreate(_adlMallocKeepAlive, 1, out _adlContext) != 0 || _adlContext == IntPtr.Zero) {
        ShutdownAmdAdl();
        return;
      }
      if (pDestroy != IntPtr.Zero) _adlDestroy = (Adl2MainControlDestroyDel)Marshal.GetDelegateForFunctionPointer(pDestroy, typeof(Adl2MainControlDestroyDel));
      var fnCount = (Adl2AdapterNumberOfAdaptersGetDel)Marshal.GetDelegateForFunctionPointer(pCount, typeof(Adl2AdapterNumberOfAdaptersGetDel));
      if (fnCount(_adlContext, out _adlAdapterCount) != 0 || _adlAdapterCount <= 0) {
        ShutdownAmdAdl();
        return;
      }
      if (_adlAdapterCount > 8) _adlAdapterCount = 8;
      if (pTemp5 != IntPtr.Zero) _adlGetTemp5 = (Adl2Overdrive5TemperatureGetDel)Marshal.GetDelegateForFunctionPointer(pTemp5, typeof(Adl2Overdrive5TemperatureGetDel));
      if (pTempN != IntPtr.Zero) _adlGetTempN = (Adl2OverdriveNTemperatureGetDel)Marshal.GetDelegateForFunctionPointer(pTempN, typeof(Adl2OverdriveNTemperatureGetDel));
      if (pAct5 != IntPtr.Zero) _adlGetActivity5 = (Adl2Overdrive5CurrentActivityGetDel)Marshal.GetDelegateForFunctionPointer(pAct5, typeof(Adl2Overdrive5CurrentActivityGetDel));
      _adlReady = true;
    } catch {
      ShutdownAmdAdl();
    }
  }

  static void ShutdownAmdAdl() {
    try { if (_adlReady && _adlDestroy != null && _adlContext != IntPtr.Zero) _adlDestroy(_adlContext); } catch {}
    _adlReady = false;
    _adlContext = IntPtr.Zero;
    _adlAdapterCount = 0;
    if (_adlLib != IntPtr.Zero) {
      try { FreeLibrary(_adlLib); } catch {}
      _adlLib = IntPtr.Zero;
    }
  }

  static void ReadAmdAdlThrottled(out float gpuUsage, out float gpuTemp) {
    EnsureAmdAdlInitialized();
    if (!_adlReady || _adlContext == IntPtr.Zero) { gpuUsage = -1f; gpuTemp = -1f; return; }

    long nowMs = MonotonicMs();
    if (_lastAdlPollMs != 0 && (nowMs - _lastAdlPollMs) < 850) {
      gpuUsage = _cachedAdlUsage; gpuTemp = _cachedAdlTemp; return;
    }
    _lastAdlPollMs = nowMs;

    float bestTemp = -1f;
    float bestUsage = -1f;
    try {
      for (int i = 0; i < _adlAdapterCount; i++) {
        if (_adlGetTempN != null) {
          int milliC;
          if (_adlGetTempN(_adlContext, i, 1 /* EDGE */, out milliC) == 0) {
            float c = milliC / 1000f;
            if (c > 10f && c < 140f && c > bestTemp) bestTemp = c;
          }
        }
        if (bestTemp <= 0f && _adlGetTemp5 != null) {
          var tStruct = new AdlTemperature { iSize = Marshal.SizeOf(typeof(AdlTemperature)) };
          if (_adlGetTemp5(_adlContext, i, 0, ref tStruct) == 0) {
            float c = tStruct.iTemperature / 1000f;
            if (c > 10f && c < 140f && c > bestTemp) bestTemp = c;
          }
        }
        if (_adlGetActivity5 != null) {
          var act = new AdlPmActivity { iSize = Marshal.SizeOf(typeof(AdlPmActivity)) };
          if (_adlGetActivity5(_adlContext, i, ref act) == 0 && act.iActivityPercent >= 0 && act.iActivityPercent <= 100) {
            if (act.iActivityPercent > bestUsage) bestUsage = (float)act.iActivityPercent;
          }
        }
      }
    } catch {}

    _cachedAdlUsage = bestUsage;
    _cachedAdlTemp = bestTemp;
    gpuUsage = _cachedAdlUsage;
    gpuTemp = _cachedAdlTemp;
  }

  static void RefreshPdhGpuCounters() {
    try {
      var cat = new PerformanceCounterCategory("GPU Engine");
      string[] names = cat.GetInstanceNames();
      var activeSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

      foreach (string inst in names) {
        if (inst.IndexOf("engtype_3D", StringComparison.OrdinalIgnoreCase) < 0) continue;
        activeSet.Add(inst);
        if (!_pdhGpuCounterMap.ContainsKey(inst)) {
          var ctr = new PerformanceCounter("GPU Engine", "Utilization Percentage", inst, true);
          try {
            ctr.NextValue(); // prime baseline
            _pdhGpuCounterMap[inst] = ctr;
          } catch {
            try { ctr.Dispose(); } catch {}
          }
        }
      }

      // Dispose stale counters for exited game/app PIDs so handles never leak
      var staleKeys = new List<string>();
      foreach (string existing in _pdhGpuCounterMap.Keys) {
        if (!activeSet.Contains(existing)) staleKeys.Add(existing);
      }
      foreach (string k in staleKeys) {
        PerformanceCounter oldCtr = _pdhGpuCounterMap[k];
        _pdhGpuCounterMap.Remove(k);
        try { oldCtr.Dispose(); } catch {}
      }

      _pdhGpuReady = _pdhGpuCounterMap.Count > 0;
    } catch {
      _pdhGpuReady = _pdhGpuCounterMap.Count > 0;
    }
  }

  static float ReadPdhGpuFallback() {
    long nowMs = MonotonicMs();
    if (_lastPdhGpuPollMs != 0 && (nowMs - _lastPdhGpuPollMs) < 1800) {
      return _cachedPdhGpuUsage;
    }
    _lastPdhGpuPollMs = nowMs;

    // Throttle GPU Engine enumeration (every 30s, only when hardware telemetry is actively demanded)
    if (!_wantHw) return _cachedPdhGpuUsage;
    if (_lastPdhGpuRefreshMs == 0 || (nowMs - _lastPdhGpuRefreshMs) >= 30000) {
      bool firstInit = (_lastPdhGpuRefreshMs == 0);
      _lastPdhGpuRefreshMs = nowMs;
      RefreshPdhGpuCounters();
      if (firstInit) return -1f;
    }
    if (!_pdhGpuReady) return -1f;

    try {
      double sum = 0.0;
      var deadKeys = new List<string>();
      foreach (KeyValuePair<string, PerformanceCounter> kv in _pdhGpuCounterMap) {
        try {
          sum += kv.Value.NextValue();
        } catch {
          deadKeys.Add(kv.Key);
        }
      }
      foreach (string dk in deadKeys) {
        PerformanceCounter oldCtr = _pdhGpuCounterMap[dk];
        _pdhGpuCounterMap.Remove(dk);
        try { oldCtr.Dispose(); } catch {}
      }
      if (sum < 0) sum = 0;
      if (sum > 100) sum = 100;
      _cachedPdhGpuUsage = (float)sum;
    } catch {}
    return _cachedPdhGpuUsage;
  }

  static float ReadAcpiCpuTempFallback() {
    long nowMs = MonotonicMs();
    if (_lastThermMs != 0 && (nowMs - _lastThermMs) < _thermPollIntervalMs) {
      return _cachedThermTemp;
    }
    _lastThermMs = nowMs;

    float maxC = -1f;

    // 1. Locale-independent WMI ACPI thermal zones (works on laptops & OEM boards on any OS language)
    try {
      using (var searcher = new ManagementObjectSearcher(@"root\WMI", "SELECT CurrentTemperature FROM MSAcpi_ThermalZoneTemperature"))
      using (var results = searcher.Get()) {
        foreach (ManagementBaseObject obj in results) {
          using (obj) {
            object raw = obj["CurrentTemperature"];
            if (raw == null) continue;
            float dk = Convert.ToSingle(raw, CultureInfo.InvariantCulture);
            float c = (dk / 10.0f) - 273.15f;
            if (c > 10f && c < 125f && c > maxC) maxC = c;
          }
        }
      }
    } catch {}

    // 2. Driverless PDH fallback if WMI returned nothing
    if (maxC <= 0f) {
      if (!_pdhThermAttempted) {
        _pdhThermAttempted = true;
        try {
          var cat = new PerformanceCounterCategory("Thermal Zone Information");
          foreach (string inst in cat.GetInstanceNames()) {
            var c = new PerformanceCounter("Thermal Zone Information", "Temperature", inst, true);
            try { c.NextValue(); _pdhThermCounters.Add(c); } catch { c.Dispose(); }
          }
        } catch {}
      }
      foreach (var c in _pdhThermCounters) {
        try {
          float k = c.NextValue();
          float celsius = k > 200f ? (k - 273.15f) : k;
          if (celsius > 10f && celsius < 125f && celsius > maxC) maxC = celsius;
        } catch {}
      }
    }

    _thermPollIntervalMs = maxC > 0f ? 5000 : 60000;
    _cachedThermTemp = maxC;
    return maxC;
  }

  static string ReadHardwareLine() {
    float cpuUsage = -1f, cpuTemp = -1f;
    float bestGpuUsage = -1f, bestGpuTemp = -1f;
    string gpuName = "";

    // 1. User-mode Win32 GetSystemTimes CPU load (exact OS delta, zero ring-0 driver)
    float osCpu = SampleOsCpuUsage();
    if (osCpu >= 0f) cpuUsage = osCpu;

    // 2. Driverless ACPI Thermal Zone CPU temperature (WMI / PDH)
    float acpiT = ReadAcpiCpuTempFallback();
    if (acpiT > 0.5f) cpuTemp = acpiT;

    // 3. Official User-Mode Multi-GPU NVIDIA NVML, AMD ADL, Intel IGCL & Dynamic PDH GPU Engine
    float nvUsage, nvTemp; string nvName;
    ReadNvmlThrottled(out nvUsage, out nvTemp, out nvName);
    if (bestGpuUsage < 0f && nvUsage >= 0f) bestGpuUsage = nvUsage;
    if (bestGpuTemp <= 0f && nvTemp > 0f) bestGpuTemp = nvTemp;
    if (string.IsNullOrEmpty(gpuName) && !string.IsNullOrEmpty(nvName)) gpuName = nvName;

    if (bestGpuUsage < 0f || bestGpuTemp <= 0f) {
      float adlUsage, adlTemp;
      ReadAmdAdlThrottled(out adlUsage, out adlTemp);
      if (bestGpuUsage < 0f && adlUsage >= 0f) bestGpuUsage = adlUsage;
      if (bestGpuTemp <= 0f && adlTemp > 0f) bestGpuTemp = adlTemp;
    }

    if (bestGpuUsage < 0f && _wantHw) {
      float pdhGpu = ReadPdhGpuFallback();
      if (pdhGpu >= 0f) bestGpuUsage = pdhGpu;
    }
    if (string.IsNullOrEmpty(gpuName)) {
      gpuName = GetWmiGpuNameFallback();
    }

    // 4. Optional Read-Only Shared Memory (MAHM/RTSS if user already runs Afterburner/RivaTuner)
    long probeNowMs = MonotonicMs();
    bool hasMahm = false;
    float mahmFps = -1f;
    if ((cpuTemp <= 0f || bestGpuUsage < 0f || bestGpuTemp <= 0f) && probeNowMs >= _nextMahmProbeMs) {
      bool foundMahm = false;
      try {
        using (var mmf = MemoryMappedFile.OpenExisting("MAHMSharedMemory", MemoryMappedFileRights.Read))
        using (var acc = mmf.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read)) {
          int hdrSz = Marshal.SizeOf(typeof(MahmHeader));
          int entryStructSz = Marshal.SizeOf(typeof(MahmEntry));
          if (acc.Capacity >= hdrSz) {
            MahmHeader h;
            acc.Read(0, out h);
            long totalNeeded = (long)h.hsz + (long)h.num * (long)h.esz;
            if (h.sig == 0x4D41484Du &&
                h.hsz >= (uint)hdrSz && h.hsz <= 65536u &&
                h.esz >= (uint)entryStructSz && h.esz <= 8192u &&
                h.num > 0u && h.num < 512u &&
                totalNeeded <= acc.Capacity) {
              foundMahm = true;
              hasMahm = true;
              int reqLen = (int)h.esz;
              if (_mahmBuf == null || _mahmBuf.Length < reqLen) _mahmBuf = new byte[reqLen];
              GCHandle gch = GCHandle.Alloc(_mahmBuf, GCHandleType.Pinned);
              try {
                IntPtr ptr = gch.AddrOfPinnedObject();
                for (int i = 0; i < (int)h.num; i++) {
                  acc.ReadArray(h.hsz + (long)i * h.esz, _mahmBuf, 0, (int)h.esz);
                  MahmEntry e = (MahmEntry)Marshal.PtrToStructure(ptr, typeof(MahmEntry));
                  if (e.data > 1e30f || float.IsNaN(e.data) || string.IsNullOrEmpty(e.srcName)) continue;
                  string n = e.srcName;
                  if (cpuTemp <= 0f && (n == "CPU temperature" || n == "CPU package" || n == "CPU1 temperature") && e.data > 0f && e.data < 130f) cpuTemp = e.data;
                  else if (n == "Framerate" && e.data > 0f) mahmFps = e.data;
                  else if (bestGpuUsage < 0f && n.StartsWith("GPU") && n.EndsWith(" usage") && !n.Contains("FB") && !n.Contains("VID") && !n.Contains("BUS") && !n.Contains("memory")) {
                    bestGpuUsage = e.data;
                  } else if (bestGpuTemp <= 0f && n.StartsWith("GPU") && n.EndsWith(" temperature")) {
                    bestGpuTemp = e.data;
                  }
                }
              } finally { gch.Free(); }
            }
          }
        }
      } catch {}
      _nextMahmProbeMs = foundMahm ? 0 : (probeNowMs + 15000);
    }

    // 4. Standalone Native Windows ETW FPS (Foreground app / game)
    uint fgPid = 0;
    IntPtr fgWnd = GetForegroundWindow();
    if (fgWnd != IntPtr.Zero) GetWindowThreadProcessId(fgWnd, out fgPid);

    float finalFps = -1f;
    string fpsSrc = "";
    string fpsApp = "";
    float avgFrameTimeMs = -1f;
    float fps1Low = -1f;
    float fps01Low = -1f;
    float renderedFps = -1f;
    bool frameGenActive = false;
    if (_wantFps) {
      EtwFpsTracker.Sample(fgWnd, fgPid, out finalFps, out fpsSrc, out fpsApp, out avgFrameTimeMs, out fps1Low, out fps01Low, out renderedFps, out frameGenActive);
    }

    // Optional RTSS/MAHM FPS fallback ONLY if ETW had no active sample & RTSS happens to be running (strictly read-only)
    if (finalFps <= 0f && _wantFps && probeNowMs >= _nextRtssProbeMs) {
      bool foundRtss = false;
      try {
        using (var mmf = MemoryMappedFile.OpenExisting("RTSSSharedMemoryV2", MemoryMappedFileRights.Read))
        using (var acc = mmf.CreateViewAccessor(0, 0, MemoryMappedFileAccess.Read)) {
          if (acc.Capacity >= 20) {
            uint sig = acc.ReadUInt32(0);
            if (sig == 0x52545353u) {
              uint entrySz = acc.ReadUInt32(8);
              uint arrOff = acc.ReadUInt32(12);
              uint arrCnt = acc.ReadUInt32(16);
              if (entrySz >= 284u && entrySz <= 8192u && arrOff >= 20u && arrCnt > 0u) {
                uint maxEntries = Math.Min(arrCnt, 64u);
                if ((long)arrOff + (long)maxEntries * (long)entrySz <= acc.Capacity) {
                  foundRtss = true;
                  float anyGameFps = -1f; string anyGameName = "";
                  float fgUtilFps = -1f; string fgUtilName = "";
                  for (uint i = 0; i < maxEntries; i++) {
                    long off = arrOff + (long)i * entrySz;
                    uint pid = acc.ReadUInt32(off);
                    if (pid == 0) continue;
                    uint t0 = acc.ReadUInt32(off + 268);
                    uint t1 = acc.ReadUInt32(off + 272);
                    uint frames = acc.ReadUInt32(off + 276);
                    uint frameTimeUs = acc.ReadUInt32(off + 280);
                    float f = -1f;
                    if (t1 > t0 && frames > 0) f = (frames * 1000.0f) / (float)(t1 - t0);
                    else if (frameTimeUs > 0 && frameTimeUs < 1000000) f = 1000000.0f / (float)frameTimeUs;
                    if (f > 1f && f < 2000f) {
                      acc.ReadArray(off + 4, _rtssNameBuf, 0, 260);
                      int nul = Array.IndexOf(_rtssNameBuf, (byte)0);
                      string app = Encoding.ASCII.GetString(_rtssNameBuf, 0, nul >= 0 ? nul : 260);
                      int bs = app.LastIndexOf('\\');
                      if (bs >= 0) app = app.Substring(bs + 1);
                      if (EtwFpsTracker.IsIgnoredProcess(app)) continue;
                      if (!EtwFpsTracker.IsProcessWindowVisible(pid, app)) continue;
                      if (pid == fgPid && !EtwFpsTracker.IsDesktopProductivityApp(app)) { finalFps = f; fpsSrc = "RTSS"; fpsApp = app; break; }
                      if (!EtwFpsTracker.IsDesktopProductivityApp(app) && anyGameFps < 0) { anyGameFps = f; anyGameName = app; }
                      else if (pid == fgPid && f >= 18f && fgUtilFps < 0) { fgUtilFps = f; fgUtilName = app; }
                    }
                  }
                  if (finalFps <= 0f) {
                    if (anyGameFps > 0f) { finalFps = anyGameFps; fpsSrc = "RTSS"; fpsApp = anyGameName; }
                    else if (fgUtilFps > 0f) { finalFps = fgUtilFps; fpsSrc = "RTSS"; fpsApp = fgUtilName; }
                  }
                }
              }
            }
          }
        }
      } catch {}
      _nextRtssProbeMs = foundRtss ? 0 : (probeNowMs + 15000);
    }
    if (finalFps <= 0f && mahmFps > 0f) { finalFps = mahmFps; fpsSrc = "Afterburner"; }
    if (finalFps > 0f && frameGenActive && renderedFps >= 1f) {
      avgFrameTimeMs = 1000.0f / renderedFps;
    } else if (finalFps > 0f && avgFrameTimeMs <= 0f) {
      avgFrameTimeMs = 1000.0f / finalFps;
    }

    // 5. Exclusive Fullscreen D3D Detection (SHQueryUserNotificationState == QUNS_RUNNING_D3D_FULL_SCREEN = 3)
    int d3dFs = 0;
    try {
      int quns;
      if (SHQueryUserNotificationState(out quns) == 0 && quns == 3) {
        d3dFs = 1;
      }
    } catch {}

    string safeApp = (fpsApp ?? "").Replace("|", " ").Trim();
    string safeGpuName = (gpuName ?? "").Replace("|", " ").Trim();

    return string.Format(
      CultureInfo.InvariantCulture,
      "HW|{0}|{1:F1}|{2:F1}|{3:F1}|{4:F1}|{5:F1}|{6}|{7}|{8}|{9}|0|{10}|{11:F2}|{12:F1}|{13:F1}|{14:F1}|{15}",
      hasMahm ? 1 : 0, cpuUsage, cpuTemp, bestGpuUsage, bestGpuTemp,
      finalFps, fpsSrc, safeApp, safeGpuName,
      EtwFpsTracker.Status, d3dFs,
      avgFrameTimeMs, fps1Low, fps01Low,
      renderedFps, frameGenActive ? 1 : 0
    );
  }

  static long _lastBwTotalBytes = -1;
  static int _bwFlatTicks = 0;

  static string ReadBandwidthLine() {
    try {
      bool forceRefresh = (_bwTick % 10 == 0) || _cachedNics.Length == 0 || _bwFlatTicks >= 5;
      if (forceRefresh) {
        var all = NetworkInterface.GetAllNetworkInterfaces();
        var filtered = new List<NetworkInterface>();
        foreach (var ni in all) {
          if (ni.OperationalStatus == OperationalStatus.Up &&
              ni.NetworkInterfaceType != NetworkInterfaceType.Loopback &&
              ni.NetworkInterfaceType != NetworkInterfaceType.Tunnel &&
              !VirtualDescRegex.IsMatch(ni.Description ?? "")) {
            filtered.Add(ni);
          }
        }
        // Fallback: if physical NICs are absent or show 0 while VPN/Tunnel moves data, include all Up non-loopback NICs
        if (filtered.Count == 0 || _bwFlatTicks >= 5) {
          var withTraffic = new List<NetworkInterface>();
          foreach (var ni in all) {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            try {
              var st = ni.GetIPStatistics();
              if (st.BytesReceived > 0 || st.BytesSent > 0) withTraffic.Add(ni);
            } catch {}
          }
          if (filtered.Count == 0) {
            _cachedNics = withTraffic.ToArray();
          } else {
            // Keep physical NICs plus any active tunnel only if physical NICs stayed completely idle
            long physBytes = 0;
            foreach (var pni in filtered) {
              try {
                var pst = pni.GetIPStatistics();
                physBytes += pst.BytesReceived + pst.BytesSent;
              } catch {}
            }
            _cachedNics = (physBytes == 0 && withTraffic.Count > 0) ? withTraffic.ToArray() : filtered.ToArray();
          }
          _bwFlatTicks = 0;
        } else {
          _cachedNics = filtered.ToArray();
        }
        // Reset baseline delta tracking whenever the active NIC set changes (e.g. physical <-> VPN tunnel)
        var sigIds = new List<string>();
        foreach (var ni in _cachedNics) {
          sigIds.Add(ni.Id ?? ni.Name ?? "");
        }
        sigIds.Sort(StringComparer.OrdinalIgnoreCase);
        string nextSig = string.Join("|", sigIds.ToArray());
        if (!string.Equals(nextSig, _cachedNicSignature, StringComparison.Ordinal)) {
          _cachedNicSignature = nextSig;
          _lastBwTotalBytes = -1;
          _bwFlatTicks = 0;
        }
      }
      _bwTick++;

      long rx = 0, tx = 0;
      var names = new List<string>();
      foreach (var ni in _cachedNics) {
        try {
          var s = ni.GetIPStatistics();
          rx += s.BytesReceived;
          tx += s.BytesSent;
          string n = (ni.Name ?? "").Trim();
          if (!string.IsNullOrEmpty(n) && !names.Contains(n)) names.Add(n);
        } catch {}
      }
      long sum = rx + tx;
      if (sum == _lastBwTotalBytes) _bwFlatTicks++;
      else { _lastBwTotalBytes = sum; _bwFlatTicks = 0; }
      string lbl = names.Count > 0 ? string.Join(", ", names.ToArray()).Replace("|", " ") : "Offline";
      return "BW|" + rx.ToString(CultureInfo.InvariantCulture) + "|" + tx.ToString(CultureInfo.InvariantCulture) + "|" + lbl;
    } catch {
      _cachedNics = new NetworkInterface[0];
      return "BW|0|0|Offline";
    }
  }

  static void BwLoop() {
    while (_running) {
      try {
        if (_wantBw) {
          EmitStdoutLine(ReadBandwidthLine());
        }
        if (_wantAppBw) {
          EmitStdoutLine(EtwAppBwTracker.SampleAndBuildLine());
        }
      } catch {}
      _bwWakeEvent.WaitOne((_wantBw || _wantAppBw) ? 1000 : Timeout.Infinite);
    }
  }

  static void StdinLoop() {
    try {
      string line;
      while ((line = Console.ReadLine()) != null) {
        string t = line.Trim();
        if (t.Equals("QUIT", StringComparison.OrdinalIgnoreCase)) {
          _wantAppBw = false;
          EtwAppBwTracker.StopSession();
          EtwFpsTracker.StopSession();
          break;
        }
        if (t.Equals("REINIT", StringComparison.OrdinalIgnoreCase)) {
          EtwFpsTracker.ResetAndRetry(_wantHw && _wantFps);
          EtwAppBwTracker.ResetAndRetry(_wantAppBw);
          _wakeEvent.Set();
          _bwWakeEvent.Set();
          continue;
        }
        if (t.StartsWith("HUD ", StringComparison.OrdinalIgnoreCase)) {
          string[] hp = t.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
          lock (_hudLock) {
            _hudHwnds.Clear();
            for (int idx = 1; idx < hp.Length; idx++) {
              long rawPtr;
              if (long.TryParse(hp[idx], out rawPtr) && rawPtr != 0) {
                _hudHwnds.Add(new IntPtr(rawPtr));
              }
            }
            _hudCount = _hudHwnds.Count;
          }
          AssertHudTopmostNative();
          continue;
        }
        if (t.StartsWith("MODE ", StringComparison.OrdinalIgnoreCase)) {
          string[] p = t.Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
          if (p.Length >= 4) {
            _wantHw = p[1] == "1";
            _wantBw = p[2] == "1";
            _wantFps = p[3] == "1";
            if (p.Length >= 5) {
              int ms;
              if (int.TryParse(p[4], out ms) && ms >= 500 && ms <= 10000) _intervalMs = ms;
            }
            _wantAppBw = (p.Length >= 6 && p[5] == "1");
            EtwFpsTracker.SetActive(_wantHw && _wantFps);
            EtwAppBwTracker.SetActive(_wantAppBw);
            _wakeEvent.Set();
            _bwWakeEvent.Set();
          }
        }
      }
    } catch {}
    _running = false;
    _wakeEvent.Set();
    _bwWakeEvent.Set();
  }

  const uint PROCESS_SET_QUOTA = 0x0100;
  const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
  const int SHCNE_ASSOCCHANGED = 0x08000000;

  // <auto-generated:anticheat-guard>
  // Synchronized 1:1 with electron/engines/anticheat-guard.js by scripts/gen-shared-contracts.mjs (do not edit manually)
  static readonly Regex ProtectedTrimProcessRegex = new Regex(
    @"^(?:system|idle|registry|memory compression|ntoskrnl|smss|csrss|wininit|services|lsass|lsaiso|dwm|audiodg|svchost|winlogon|fontdrvhost|sihost|explorer|msmpeng|nissrv|securityhealth.*|smartscreen|skullneel.*|sn_telemetry.*|vgc|vgk|vgtray|vanguard.*|faceit.*|easyanticheat.*|eac.*|beservice.*|bedaisy.*|beclient.*|battleye.*|ricochet.*|randgrid.*|pnkbstr.*|punkbuster.*|nprotect.*|gameguard.*|npgg.*|gamemon.*|xhunter.*|wellbia.*|xigncode.*|hoyokprotect.*|mhyprot.*|sguard.*|tenprotect.*|ace-guard.*|anti-cheat-expert.*|equ8.*|neac.*|akros.*|esportal.*|challengermode.*|fairfight.*|eaanticheat.*|javelin.*|blackcipher.*|nexonguard.*|denuvo.*|esea.*|eseadriver.*|hyperion.*|byfron.*|robloxplayerbeta|.*anti[-_]?cheat.*|steam.*|riot.*|leagueclient.*|league of legends.*|valorant.*|epicgames.*|epicwebhelper.*|battle\.net.*|battlenet.*|blizzard.*|eadesktop.*|eabackgroundservice.*|ealauncher.*|origin.*|ubisoft.*|upc|uplay.*|gog.*|galaxyclient.*|galaxycommunication.*|xbox.*|gamingservices.*)$",
    RegexOptions.IgnoreCase | RegexOptions.Compiled
  );

  static readonly Regex ProtectedTrimPathRegex = new Regex(
    @"(?:^|[\\/._\-\s])(?:riot[\s._-]*vanguard|vanguard[^\\/]*|(?:vgc|vgk|vgtray)(?:[\\/._\-\s]|$)|vgk[a-z0-9._-]*|faceit[^\\/]*|easyanticheat[^\\/]*|eac(?:[\\/._\-\s]|$)|battleye[^\\/]*|(?:beservice|bedaisy|beclient)[^\\/]*|ricochet[^\\/]*|randgrid[^\\/]*|(?:punkbuster|pnkbstr)[^\\/]*|(?:nprotect|gameguard|npgg)[^\\/]*|(?:xigncode|wellbia|xhunter)[^\\/]*|(?:hoyokprotect|mhyprot)[^\\/]*|(?:sguard|tenprotect|anti[-_\s]?cheat[-_\s]?expert)[^\\/]*|(?:equ8|neac|akros|esportal|challengermode|fairfight)[^\\/]*|(?:eaanticheat|javelin|blackcipher|nexonguard|denuvo|esea|eseadriver|hyperion|byfron)[^\\/]*|[^\\/]*anti[\s._-]*cheat[^\\/]*|riot[\s._-]*games|riotclient[^\\/]*|steam(?:apps|library|client|works|service)?(?:[\\/._\-\s]|$)|epic[\s._-]*games|epicgameslauncher|epicwebhelper|battle\.net|battlenet|blizzard|ea[\s._-]*(?:desktop|games|app)|electronic[\s._-]*arts|origin[\s._-]*games|origin(?:[\\/]|$)|ubisoft(?:[\s._-]*(?:connect|game[\s._-]*launcher))?|uplay|gog[\s._-]*galaxy|galaxyclient|gog\.com|xboxgames|gamingservices|windowsapps|xbox(?:[\\/._\-\s]|$)|windows[\\/](?:system32|syswow64)(?:[\\/]|$)|(?:windows[\s._-]*defender(?![\\/]scans[\\/]history)|windefend|securityhealth|smartscreen)(?:[\\/._\-\s]|$))",
    RegexOptions.IgnoreCase | RegexOptions.Compiled
  );
  // </auto-generated:anticheat-guard>

  static readonly Regex TrimExtraProtectedProcessRegex = new Regex(
    @"^(?:explorer|sihost|ctfmon|runtimebroker|searchhost|startmenuexperiencehost|shellexperiencehost|powershell|pwsh|conhost|windowsterminal|overwolf.*|obs64|obs32|streamlabs.*|discord.*|rtss.*|msiafterburner|nvcontainer|nvdisplay.*|amdrsserv|radeonsoftware|steelseries.*|razer.*|lghub.*|icue.*)$",
    RegexOptions.IgnoreCase | RegexOptions.Compiled
  );

  static string NormalizeProcessToken(string rawName) {
    if (string.IsNullOrWhiteSpace(rawName)) return "";
    string trimmed = rawName.Trim();
    if (trimmed.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) {
      trimmed = trimmed.Substring(0, trimmed.Length - 4);
    }
    return trimmed.Trim();
  }

  static int TrimWorkingSetsOneShot() {
    int trimmedCount = 0;
    int skippedCount = 0;
    uint selfPid = (uint)Process.GetCurrentProcess().Id;
    uint fgPid = 0;
    try {
      IntPtr fgWnd = GetForegroundWindow();
      if (fgWnd != IntPtr.Zero) GetWindowThreadProcessId(fgWnd, out fgPid);
    } catch {}

    IntPtr snap = CreateToolhelp32Snapshot(2 /* TH32CS_SNAPPROCESS */, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) {
      Console.WriteLine("{\"trimmedCount\":0,\"skippedCount\":0}");
      return 1;
    }

    try {
      var pe = new PROCESSENTRY32W();
      pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
      if (Process32FirstW(snap, ref pe)) {
        var pathBuf = new StringBuilder(1024);
        do {
          uint pid = pe.th32ProcessID;
          if (pid <= 4 || pid == selfPid || (fgPid != 0 && pid == fgPid)) {
            skippedCount++;
            continue;
          }

          string procToken = NormalizeProcessToken(pe.szExeFile);
          if (string.IsNullOrEmpty(procToken) ||
              ProtectedTrimProcessRegex.IsMatch(procToken) ||
              TrimExtraProtectedProcessRegex.IsMatch(procToken)) {
            skippedCount++;
            continue;
          }

          // Step 1: Strictly read-only handle (PROCESS_QUERY_LIMITED_INFORMATION) to validate image path/name
          IntPtr hQuery = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
          if (hQuery == IntPtr.Zero) {
            skippedCount++;
            continue;
          }

          bool eligibleForTrim = false;
          try {
            pathBuf.Length = 0;
            uint cap = (uint)pathBuf.Capacity;
            if (!QueryFullProcessImageNameW(hQuery, 0, pathBuf, ref cap) || cap == 0) {
              skippedCount++;
              continue;
            }
            string exePath = pathBuf.ToString();
            if (string.IsNullOrWhiteSpace(exePath) || ProtectedTrimPathRegex.IsMatch(exePath)) {
              skippedCount++;
              continue;
            }
            string fileToken = NormalizeProcessToken(Path.GetFileName(exePath));
            if (string.IsNullOrEmpty(fileToken) ||
                ProtectedTrimProcessRegex.IsMatch(fileToken) ||
                TrimExtraProtectedProcessRegex.IsMatch(fileToken)) {
              skippedCount++;
              continue;
            }
            eligibleForTrim = true;
          } catch {
            skippedCount++;
            continue;
          } finally {
            CloseHandle(hQuery);
          }

          if (!eligibleForTrim) continue;

          // Step 2: Reopen with minimal PROCESS_SET_QUOTA ONLY for verified eligible processes
          IntPtr hTrim = OpenProcess(PROCESS_SET_QUOTA, false, pid);
          if (hTrim == IntPtr.Zero) {
            skippedCount++;
            continue;
          }
          try {
            if (EmptyWorkingSet(hTrim) != 0) {
              trimmedCount++;
            } else {
              skippedCount++;
            }
          } catch {
            skippedCount++;
          } finally {
            CloseHandle(hTrim);
          }
        } while (Process32NextW(snap, ref pe));
      }
    } finally {
      CloseHandle(snap);
    }

    Console.WriteLine(string.Format(
      CultureInfo.InvariantCulture,
      "{{\"trimmedCount\":{0},\"skippedCount\":{1}}}",
      trimmedCount,
      skippedCount
    ));
    return 0;
  }

  // ── Fast Read-Only One-Shot Process / Service / WU-Lock Queries ─────────────
  const uint SC_MANAGER_CONNECT = 0x0001;
  const uint SERVICE_QUERY_STATUS = 0x0004;
  const uint SERVICE_RUNNING = 0x00000004;

  [StructLayout(LayoutKind.Sequential)]
  struct SERVICE_STATUS {
    public uint dwServiceType;
    public uint dwCurrentState;
    public uint dwControlsAccepted;
    public uint dwWin32ExitCode;
    public uint dwServiceSpecificExitCode;
    public uint dwCheckPoint;
    public uint dwWaitHint;
  }

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr OpenSCManagerW(string lpMachineName, string lpDatabaseName, uint dwDesiredAccess);

  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr OpenServiceW(IntPtr hSCManager, string lpServiceName, uint dwDesiredAccess);

  [DllImport("advapi32.dll", SetLastError = true)]
  static extern bool QueryServiceStatus(IntPtr hService, out SERVICE_STATUS lpServiceStatus);

  [DllImport("advapi32.dll", SetLastError = true)]
  static extern bool CloseServiceHandle(IntPtr hSCObject);

  // ── Unbuffered Direct I/O Disk Benchmark P/Invoke ───────────────────────────
  const uint GENERIC_READ = 0x80000000;
  const uint GENERIC_WRITE = 0x40000000;
  const uint CREATE_NEW = 1;
  const uint OPEN_EXISTING = 3;
  const uint FILE_FLAG_NO_BUFFERING = 0x20000000;
  const uint FILE_FLAG_WRITE_THROUGH = 0x80000000;
  const int FILE_BEGIN = 0;

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern IntPtr CreateFileW(
    string lpFileName,
    uint dwDesiredAccess,
    uint dwShareMode,
    IntPtr lpSecurityAttributes,
    uint dwCreationDisposition,
    uint dwFlagsAndAttributes,
    IntPtr hTemplateFile
  );

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool WriteFile(IntPtr hFile, IntPtr lpBuffer, uint nNumberOfBytesToWrite, out uint lpNumberOfBytesWritten, IntPtr lpOverlapped);

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool ReadFile(IntPtr hFile, IntPtr lpBuffer, uint nNumberOfBytesToRead, out uint lpNumberOfBytesRead, IntPtr lpOverlapped);

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetFilePointerEx(IntPtr hFile, long liDistanceToMove, out long lpNewFilePointer, uint dwMoveMethod);

  static List<string> ParseCsvArg(string raw) {
    var list = new List<string>();
    if (string.IsNullOrWhiteSpace(raw)) return list;
    var parts = raw.Split(',');
    for (int i = 0; i < parts.Length; i++) {
      string t = (parts[i] ?? "").Trim();
      if (t.Length > 0 && !list.Contains(t)) list.Add(t);
    }
    return list;
  }

  static string EscapeJson(string s) {
    if (string.IsNullOrEmpty(s)) return "";
    return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\r", "\\r").Replace("\n", "\\n").Replace("\t", "\\t");
  }

  static string EscapeJsonStringArray(List<string> items) {
    var sb = new StringBuilder();
    sb.Append('[');
    for (int i = 0; i < items.Count; i++) {
      if (i > 0) sb.Append(',');
      sb.Append('"').Append(EscapeJson(items[i])).Append('"');
    }
    sb.Append(']');
    return sb.ToString();
  }

  static List<string> GetRunningProcessesMatching(List<string> targets) {
    var found = new List<string>();
    if (targets == null || targets.Count == 0) return found;
    var lookup = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
    foreach (var t in targets) {
      string tok = NormalizeProcessToken(t);
      if (tok.Length > 0 && !lookup.ContainsKey(tok)) lookup[tok] = tok;
    }
    if (lookup.Count == 0) return found;
    var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    IntPtr snap = CreateToolhelp32Snapshot(2 /* TH32CS_SNAPPROCESS */, 0);
    if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return found;
    try {
      var pe = new PROCESSENTRY32W();
      pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
      if (Process32FirstW(snap, ref pe)) {
        do {
          string procTok = NormalizeProcessToken(pe.szExeFile);
          if (procTok.Length > 0 && lookup.ContainsKey(procTok) && seen.Add(procTok)) {
            found.Add(procTok);
          }
        } while (Process32NextW(snap, ref pe));
      }
    } finally {
      CloseHandle(snap);
    }
    return found;
  }

  static List<string> GetRunningServicesMatching(List<string> targets) {
    var found = new List<string>();
    if (targets == null || targets.Count == 0) return found;
    IntPtr hScm = OpenSCManagerW(null, null, SC_MANAGER_CONNECT);
    if (hScm == IntPtr.Zero) return found;
    try {
      foreach (var svcName in targets) {
        if (string.IsNullOrWhiteSpace(svcName)) continue;
        IntPtr hSvc = OpenServiceW(hScm, svcName, SERVICE_QUERY_STATUS);
        if (hSvc == IntPtr.Zero) continue;
        try {
          SERVICE_STATUS status;
          if (QueryServiceStatus(hSvc, out status) && status.dwCurrentState == SERVICE_RUNNING) {
            found.Add(svcName);
          }
        } finally {
          CloseServiceHandle(hSvc);
        }
      }
    } finally {
      CloseServiceHandle(hScm);
    }
    return found;
  }

  static bool CheckRebootPendingRegistry() {
    string[] keys = new[] {
      @"SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired",
      @"SYSTEM\CurrentControlSet\Control\Component Based Servicing\RebootPending"
    };
    foreach (var subKey in keys) {
      try {
        using (var k = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(subKey, false)) {
          if (k != null) return true;
        }
      } catch {}
    }
    return false;
  }

  static int RunCheckOneShot(List<string> procTargets, List<string> svcTargets, bool checkReboot) {
    var activeProcs = procTargets.Count > 0 ? GetRunningProcessesMatching(procTargets) : new List<string>();
    var activeSvcs = svcTargets.Count > 0 ? GetRunningServicesMatching(svcTargets) : new List<string>();
    if (checkReboot) {
      bool rebootPending = CheckRebootPendingRegistry();
      Console.WriteLine(string.Format(
        CultureInfo.InvariantCulture,
        "{{\"ok\":true,\"activeProcesses\":{0},\"activeServices\":{1},\"rebootPending\":{2}}}",
        EscapeJsonStringArray(activeProcs),
        EscapeJsonStringArray(activeSvcs),
        rebootPending ? "true" : "false"
      ));
      return 0;
    }
    if (procTargets.Count > 0 && svcTargets.Count > 0) {
      Console.WriteLine(string.Format(
        CultureInfo.InvariantCulture,
        "{{\"ok\":true,\"activeProcesses\":{0},\"activeServices\":{1}}}",
        EscapeJsonStringArray(activeProcs),
        EscapeJsonStringArray(activeSvcs)
      ));
      return 0;
    }
    var single = procTargets.Count > 0 ? activeProcs : activeSvcs;
    Console.WriteLine(string.Format(
      CultureInfo.InvariantCulture,
      "{{\"ok\":true,\"running\":{0}}}",
      EscapeJsonStringArray(single)
    ));
    return 0;
  }

  static int RunUnbufferedDiskBenchmark(string targetDir, int sizeMb) {
    if (sizeMb < 16) sizeMb = 16;
    if (sizeMb > 256) sizeMb = 256;
    // Align sizeMb to a multiple of 4 MB so every sequential block is 4 MB sector-aligned
    sizeMb = (sizeMb / 4) * 4;
    if (sizeMb < 16) sizeMb = 16;

    string dir = string.IsNullOrWhiteSpace(targetDir) ? Path.GetTempPath() : targetDir.Trim();
    try {
      dir = Path.GetFullPath(dir);
      if (!Directory.Exists(dir)) {
        Console.WriteLine("{\"ok\":false,\"unbuffered\":true,\"error\":\"Target directory does not exist.\"}");
        return 1;
      }
      var attr = File.GetAttributes(dir);
      if ((attr & FileAttributes.ReparsePoint) != 0) {
        Console.WriteLine("{\"ok\":false,\"unbuffered\":true,\"error\":\"Refused: target directory is a reparse point.\"}");
        return 1;
      }
    } catch (Exception ex) {
      Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"{0}\"}}", EscapeJson(ex.Message)));
      return 1;
    }

    const int ALIGN = 4096;
    const int BLOCK_BYTES = 4 * 1024 * 1024; // 4 MB
    int totalBlocks = sizeMb / 4;
    long totalBytes = (long)totalBlocks * BLOCK_BYTES;
    string benchFile = Path.Combine(dir, "sn_unbuf_bench_" + Guid.NewGuid().ToString("N") + ".tmp");

    IntPtr rawBuf = IntPtr.Zero;
    IntPtr hFile = new IntPtr(-1);
    try {
      rawBuf = Marshal.AllocHGlobal(BLOCK_BYTES + ALIGN);
      long rawAddr = rawBuf.ToInt64();
      long rem = rawAddr % ALIGN;
      IntPtr alignedBuf = rem == 0 ? rawBuf : new IntPtr(rawAddr + (ALIGN - rem));

      // Fill pattern into aligned buffer
      byte[] pattern = new byte[4096];
      for (int i = 0; i < pattern.Length; i++) pattern[i] = 0x3C;
      for (int off = 0; off < BLOCK_BYTES; off += pattern.Length) {
        Marshal.Copy(pattern, 0, new IntPtr(alignedBuf.ToInt64() + off), pattern.Length);
      }

      hFile = CreateFileW(
        benchFile,
        GENERIC_WRITE | GENERIC_READ,
        0,
        IntPtr.Zero,
        CREATE_NEW,
        FILE_FLAG_NO_BUFFERING | FILE_FLAG_WRITE_THROUGH,
        IntPtr.Zero
      );
      if (hFile == new IntPtr(-1) || hFile == IntPtr.Zero) {
        int err = Marshal.GetLastWin32Error();
        Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"CreateFileW write failed (err={0}).\"}}", err));
        return 1;
      }

      var sw = Stopwatch.StartNew();
      for (int i = 0; i < totalBlocks; i++) {
        uint written;
        if (!WriteFile(hFile, alignedBuf, BLOCK_BYTES, out written, IntPtr.Zero) || written != BLOCK_BYTES) {
          int err = Marshal.GetLastWin32Error();
          Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"WriteFile failed (err={0}).\"}}", err));
          return 1;
        }
      }
      sw.Stop();
      double writeSec = Math.Max(0.001, sw.Elapsed.TotalSeconds);
      int seqWriteMBs = (int)Math.Round(sizeMb / writeSec);

      CloseHandle(hFile);
      hFile = new IntPtr(-1);

      // Reopen strictly for unbuffered read bypassing OS page cache
      hFile = CreateFileW(
        benchFile,
        GENERIC_READ,
        0,
        IntPtr.Zero,
        OPEN_EXISTING,
        FILE_FLAG_NO_BUFFERING,
        IntPtr.Zero
      );
      if (hFile == new IntPtr(-1) || hFile == IntPtr.Zero) {
        int err = Marshal.GetLastWin32Error();
        Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"CreateFileW read failed (err={0}).\"}}", err));
        return 1;
      }

      sw.Reset();
      sw.Start();
      for (int i = 0; i < totalBlocks; i++) {
        uint read;
        if (!ReadFile(hFile, alignedBuf, BLOCK_BYTES, out read, IntPtr.Zero) || read != BLOCK_BYTES) {
          int err = Marshal.GetLastWin32Error();
          Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"ReadFile seq failed (err={0}).\"}}", err));
          return 1;
        }
      }
      sw.Stop();
      double readSec = Math.Max(0.001, sw.Elapsed.TotalSeconds);
      int seqReadMBs = (int)Math.Round(sizeMb / readSec);

      // Random 4K aligned reads
      const int RAND_OPS = 512;
      long maxPages = (totalBytes / ALIGN) - 1;
      sw.Reset();
      sw.Start();
      for (int i = 0; i < RAND_OPS; i++) {
        long pageIdx = ((long)i * 7919L) % maxPages;
        long pos = pageIdx * ALIGN;
        long newPos;
        if (!SetFilePointerEx(hFile, pos, out newPos, FILE_BEGIN)) continue;
        uint read4k;
        ReadFile(hFile, alignedBuf, ALIGN, out read4k, IntPtr.Zero);
      }
      sw.Stop();
      double randSec = Math.Max(0.001, sw.Elapsed.TotalSeconds);
      int random4kIops = (int)Math.Round(RAND_OPS / randSec);
      double random4kMBs = Math.Round(((RAND_OPS * (double)ALIGN) / (1024.0 * 1024.0)) / randSec, 2);

      Console.WriteLine(string.Format(
        CultureInfo.InvariantCulture,
        "{{\"ok\":true,\"unbuffered\":true,\"path\":\"{0}\",\"sizeMB\":{1},\"seqWriteMBs\":{2},\"seqReadMBs\":{3},\"random4kIops\":{4},\"random4kMBs\":{5}}}",
        EscapeJson(dir),
        sizeMb,
        seqWriteMBs,
        seqReadMBs,
        random4kIops,
        random4kMBs
      ));
      return 0;
    } catch (Exception ex) {
      Console.WriteLine(string.Format(CultureInfo.InvariantCulture, "{{\"ok\":false,\"unbuffered\":true,\"error\":\"{0}\"}}", EscapeJson(ex.Message)));
      return 1;
    } finally {
      if (hFile != new IntPtr(-1) && hFile != IntPtr.Zero) {
        try { CloseHandle(hFile); } catch {}
      }
      if (rawBuf != IntPtr.Zero) {
        try { Marshal.FreeHGlobal(rawBuf); } catch {}
      }
      try { if (File.Exists(benchFile)) File.Delete(benchFile); } catch {}
    }
  }

  // ── Pure User-Mode Windows Core Audio (WASAPI) Loopback Reference Capture ───
  static readonly Guid CLSID_MMDeviceEnumerator = new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
  static readonly Guid IID_IMMDeviceEnumerator = new Guid("A95664D2-9614-4F35-A746-DE8DB63617E6");
  static readonly Guid IID_IAudioClient = new Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2");
  static readonly Guid IID_IAudioCaptureClient = new Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317");
  static readonly Guid KSDATAFORMAT_SUBTYPE_IEEE_FLOAT = new Guid("00000003-0000-0010-8000-00AA00389B71");
  static readonly Guid KSDATAFORMAT_SUBTYPE_PCM = new Guid("00000001-0000-0010-8000-00AA00389B71");
  static readonly PropertyKey PKEY_Device_FriendlyName = new PropertyKey {
    fmtid = new Guid("A45C254E-DF1C-4EFD-8020-67D146A850E0"),
    pid = 14
  };

  [StructLayout(LayoutKind.Sequential)]
  struct PropertyKey {
    public Guid fmtid;
    public uint pid;
  }

  [StructLayout(LayoutKind.Explicit, Size = 24)]
  struct PropVariant {
    [FieldOffset(0)] public ushort vt;
    [FieldOffset(8)] public IntPtr ptrVal;
  }

  [DllImport("ole32.dll")]
  static extern int PropVariantClear(ref PropVariant pvar);

  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    int GetCount(out uint cProps);
    int GetAt(uint iProp, out PropertyKey pkey);
    int GetValue(ref PropertyKey key, out PropVariant pv);
    int SetValue(ref PropertyKey key, ref PropVariant pv);
    int Commit();
  }

  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, uint dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    int OpenPropertyStore(uint stgmAccess, out IPropertyStore ppProperties);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string ppstrId);
    int GetState(out uint pdwState);
  }

  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    int GetCount(out uint pcDevices);
    int Item(uint nDevice, out IMMDevice ppDevice);
  }

  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int dataFlow, uint dwStateMask, out IMMDeviceCollection ppDevices);
    int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string pwstrId, out IMMDevice ppDevice);
    int RegisterEndpointNotificationCallback(IntPtr pClient);
    int UnregisterEndpointNotificationCallback(IntPtr pClient);
  }

  [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioClient {
    int Initialize(int shareMode, uint streamFlags, long hnsBufferDuration, long hnsPeriodicity, IntPtr pFormat, IntPtr audioSessionGuid);
    int GetBufferSize(out uint pNumBufferFrames);
    int GetStreamLatency(out long phnsLatency);
    int GetCurrentPadding(out uint pNumPaddingFrames);
    int IsFormatSupported(int shareMode, IntPtr pFormat, out IntPtr ppClosestMatch);
    int GetMixFormat(out IntPtr ppDeviceFormat);
    int GetDevicePeriod(out long phnsDefaultDevicePeriod, out long phnsMinimumDevicePeriod);
    int Start();
    int Stop();
    int Reset();
    int SetEventHandle(IntPtr eventHandle);
    int GetService(ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppv);
  }

  [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioCaptureClient {
    int GetBuffer(out IntPtr ppData, out uint pNumFramesToRead, out uint pdwFlags, out ulong pu64DevicePosition, out ulong pu64QPCPosition);
    int ReleaseBuffer(uint numFramesRead);
    int GetNextPacketSize(out uint pNumFramesInNextPacket);
  }

  static string GetDeviceFriendlyName(IMMDevice dev) {
    IPropertyStore store = null;
    try {
      if (dev.OpenPropertyStore(0, out store) != 0 || store == null) return "";
      var key = PKEY_Device_FriendlyName;
      PropVariant pv;
      if (store.GetValue(ref key, out pv) != 0) return "";
      try {
        if (pv.vt == 31 && pv.ptrVal != IntPtr.Zero) { // VT_LPWSTR
          return Marshal.PtrToStringUni(pv.ptrVal) ?? "";
        }
        return "";
      } finally {
        try { PropVariantClear(ref pv); } catch {}
      }
    } catch {
      return "";
    } finally {
      if (store != null) try { Marshal.ReleaseComObject(store); } catch {}
    }
  }

  static int ListRenderDevicesOneShot() {
    IMMDeviceEnumerator enumerator = null;
    IMMDeviceCollection col = null;
    IMMDevice defDev = null;
    IMMDevice commDev = null;
    try {
      Type enumType = Type.GetTypeFromCLSID(CLSID_MMDeviceEnumerator);
      enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(enumType);
      string defaultId = "";
      string commId = "";
      try {
        if (enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 0 /* eConsole */, out defDev) == 0 && defDev != null) {
          defDev.GetId(out defaultId);
          defaultId = defaultId ?? "";
        }
      } catch {}
      try {
        if (enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 2 /* eCommunications */, out commDev) == 0 && commDev != null) {
          commDev.GetId(out commId);
          commId = commId ?? "";
        }
      } catch {}
      var sb = new StringBuilder();
      sb.Append("{\"ok\":true,\"devices\":[");
      if (enumerator.EnumAudioEndpoints(0 /* eRender */, 1 /* DEVICE_STATE_ACTIVE */, out col) == 0 && col != null) {
        uint count = 0;
        col.GetCount(out count);
        bool first = true;
        for (uint i = 0; i < count; i++) {
          IMMDevice dev = null;
          try {
            if (col.Item(i, out dev) != 0 || dev == null) continue;
            string id = "";
            dev.GetId(out id);
            if (string.IsNullOrEmpty(id)) continue;
            string name = GetDeviceFriendlyName(dev);
            if (string.IsNullOrEmpty(name)) name = id;
            bool isDef = !string.IsNullOrEmpty(defaultId) && id.Equals(defaultId, StringComparison.OrdinalIgnoreCase);
            bool isComm = !string.IsNullOrEmpty(commId) && id.Equals(commId, StringComparison.OrdinalIgnoreCase);
            if (!first) sb.Append(',');
            first = false;
            sb.Append("{\"id\":\"").Append(EscapeJson(id))
              .Append("\",\"name\":\"").Append(EscapeJson(name))
              .Append("\",\"isDefault\":").Append(isDef ? "true" : "false")
              .Append(",\"isDefaultComm\":").Append(isComm ? "true" : "false").Append('}');
          } finally {
            if (dev != null) try { Marshal.ReleaseComObject(dev); } catch {}
          }
        }
      }
      sb.Append("]}");
      Console.WriteLine(sb.ToString());
      return 0;
    } catch (Exception ex) {
      Console.WriteLine("{\"ok\":false,\"devices\":[],\"error\":\"" + EscapeJson(ex.Message) + "\"}");
      return 1;
    } finally {
      if (commDev != null) try { Marshal.ReleaseComObject(commDev); } catch {}
      if (defDev != null) try { Marshal.ReleaseComObject(defDev); } catch {}
      if (col != null) try { Marshal.ReleaseComObject(col); } catch {}
      if (enumerator != null) try { Marshal.ReleaseComObject(enumerator); } catch {}
    }
  }

  sealed class LoopbackBiquad {
    float b0 = 1f, b1 = 0f, b2 = 0f, a1 = 0f, a2 = 0f;
    float z1 = 0f, z2 = 0f;
    public void SetLowpass(double sampleRate, double cutoffHz, double q) {
      double w0 = 2.0 * Math.PI * Math.Min(sampleRate * 0.45, cutoffHz) / sampleRate;
      double cosw0 = Math.Cos(w0);
      double alpha = Math.Sin(w0) / (2.0 * q);
      double a0 = 1.0 + alpha;
      b0 = (float)(((1.0 - cosw0) * 0.5) / a0);
      b1 = (float)((1.0 - cosw0) / a0);
      b2 = b0;
      a1 = (float)((-2.0 * cosw0) / a0);
      a2 = (float)((1.0 - alpha) / a0);
      z1 = 0f; z2 = 0f;
    }
    public float Process(float x) {
      float y = b0 * x + z1;
      z1 = b1 * x - a1 * y + z2;
      z2 = b2 * x - a2 * y;
      return y;
    }
  }

  sealed class LoopbackEndpoint : IDisposable {
    public string DeviceId = "";
    public string DeviceName = "";
    public int SampleRate = 0;
    public int Channels = 0;
    public int BytesPerSample = 0;
    public int FrameBytes = 0;
    public bool IsFloat = false;
    public bool IsPcm = false;
    public bool EventDriven = false;
    public double InStep = 1.0;
    public double ResampPos = 0.0;
    public float PrevMono = 0f;
    public bool UseLpf = false;
    public LoopbackBiquad Lpf1 = new LoopbackBiquad();
    public LoopbackBiquad Lpf2 = new LoopbackBiquad();
    public IMMDevice Dev = null;
    public IAudioClient Client = null;
    public IAudioCaptureClient Capture = null;
    public IntPtr FormatPtr = IntPtr.Zero;
    public EventWaitHandle ReadyEvent = null;
    public byte[] ManagedRaw = new byte[16384];
    public float[] MonoBuf = new float[2048];
    public float[] Ring16k = new float[16000]; // 1s @ 16 kHz
    public int RingRead = 0;
    public int RingWrite = 0;
    public int RingCount = 0;

    public bool Open(IMMDevice device, uint loopbackFlag, uint eventCallbackFlag, out string err) {
      err = "";
      Dev = device;
      try {
        Dev.GetId(out DeviceId);
        DeviceId = DeviceId ?? "";
        DeviceName = GetDeviceFriendlyName(Dev);
        if (string.IsNullOrEmpty(DeviceName)) DeviceName = DeviceId;

        object clientObj;
        Guid iidClient = IID_IAudioClient;
        int hr = Dev.Activate(ref iidClient, 23 /* CLSCTX_ALL */, IntPtr.Zero, out clientObj);
        if (hr != 0 || clientObj == null) { err = FormatAudioHResult("Activate", hr); return false; }
        Client = (IAudioClient)clientObj;

        hr = Client.GetMixFormat(out FormatPtr);
        if (hr != 0 || FormatPtr == IntPtr.Zero) { err = FormatAudioHResult("GetMixFormat", hr); return false; }

        ushort wFormatTag = (ushort)Marshal.ReadInt16(FormatPtr, 0);
        Channels = (ushort)Marshal.ReadInt16(FormatPtr, 2);
        SampleRate = Marshal.ReadInt32(FormatPtr, 4);
        ushort wBitsPerSample = (ushort)Marshal.ReadInt16(FormatPtr, 14);
        ushort cbSize = (ushort)Marshal.ReadInt16(FormatPtr, 16);
        IsFloat = (wFormatTag == 3);
        IsPcm = (wFormatTag == 1);
        if (wFormatTag == 0xFFFE && cbSize >= 22) {
          byte[] guidBytes = new byte[16];
          Marshal.Copy(IntPtr.Add(FormatPtr, 24), guidBytes, 0, 16);
          Guid subType = new Guid(guidBytes);
          IsFloat = (subType == KSDATAFORMAT_SUBTYPE_IEEE_FLOAT);
          IsPcm = (subType == KSDATAFORMAT_SUBTYPE_PCM);
        }
        if (Channels == 0 || SampleRate < 8000 || (!IsFloat && !IsPcm)) {
          err = "Unsupported render format (" + SampleRate + " Hz, " + Channels + " ch)";
          return false;
        }
        BytesPerSample = Math.Max(1, wBitsPerSample / 8);
        FrameBytes = Channels * BytesPerSample;
        InStep = (double)SampleRate / 16000.0;
        // 4th-order Butterworth anti-aliasing LPF @ 6.8 kHz before decimation to 16 kHz (stops >8 kHz aliasing)
        UseLpf = SampleRate > 17000;
        if (UseLpf) {
          Lpf1.SetLowpass(SampleRate, 6800.0, 0.5411961);
          Lpf2.SetLowpass(SampleRate, 6800.0, 1.3065630);
        }

        // Prefer low-jitter 20 ms event-driven loopback; fall back to 20 ms polling loopback if driver rejects event callback
        hr = Client.Initialize(0 /* SHARED */, loopbackFlag | eventCallbackFlag, 200000, 0, FormatPtr, IntPtr.Zero);
        if (hr == 0) {
          ReadyEvent = new EventWaitHandle(false, EventResetMode.AutoReset);
          int evHr = Client.SetEventHandle(ReadyEvent.SafeWaitHandle.DangerousGetHandle());
          if (evHr == 0) {
            EventDriven = true;
          } else {
            ReadyEvent.Dispose();
            ReadyEvent = null;
          }
        }
        if (!EventDriven) {
          // Re-activate cleanly for polling fallback
          try { Marshal.ReleaseComObject(Client); } catch {}
          Client = null;
          hr = Dev.Activate(ref iidClient, 23, IntPtr.Zero, out clientObj);
          if (hr != 0 || clientObj == null) { err = FormatAudioHResult("Re-activate", hr); return false; }
          Client = (IAudioClient)clientObj;
          hr = Client.Initialize(0 /* SHARED */, loopbackFlag, 200000, 0, FormatPtr, IntPtr.Zero);
          if (hr != 0) { err = FormatAudioHResult("Initialize", hr); return false; }
        }

        object capObj;
        Guid iidCap = IID_IAudioCaptureClient;
        hr = Client.GetService(ref iidCap, out capObj);
        if (hr != 0 || capObj == null) { err = FormatAudioHResult("GetService(Capture)", hr); return false; }
        Capture = (IAudioCaptureClient)capObj;

        hr = Client.Start();
        if (hr != 0) { err = FormatAudioHResult("Start", hr); return false; }
        return true;
      } catch (Exception ex) {
        err = ex.Message;
        return false;
      }
    }

    public bool Drain(uint silentFlag) {
      if (Capture == null) return false;
      bool ok = true;
      uint packetFrames = 0;
      if (Capture.GetNextPacketSize(out packetFrames) != 0) return false;
      while (packetFrames > 0) {
        IntPtr pData;
        uint numFrames;
        uint flags;
        ulong devPos;
        ulong qpcPos;
        if (Capture.GetBuffer(out pData, out numFrames, out flags, out devPos, out qpcPos) != 0) {
          ok = false;
          break;
        }
        try {
          int n = (int)numFrames;
          if (n > 0) {
            if (MonoBuf.Length < n) MonoBuf = new float[n];
            bool silent = (flags & silentFlag) != 0 || pData == IntPtr.Zero;
            if (silent) {
              Array.Clear(MonoBuf, 0, n);
              if (UseLpf) {
                for (int f = 0; f < n; f++) {
                  float z = Lpf2.Process(Lpf1.Process(0f));
                  MonoBuf[f] = z;
                }
              }
            } else {
              int need = n * FrameBytes;
              if (ManagedRaw.Length < need) ManagedRaw = new byte[need];
              Marshal.Copy(pData, ManagedRaw, 0, need);
              float invCh = 1.0f / Channels;
              for (int f = 0; f < n; f++) {
                int baseOff = f * FrameBytes;
                float sum = 0f;
                for (int ch = 0; ch < Channels; ch++) {
                  int o = baseOff + ch * BytesPerSample;
                  if (IsFloat && BytesPerSample == 4) {
                    sum += BitConverter.ToSingle(ManagedRaw, o);
                  } else if (IsPcm && BytesPerSample == 2) {
                    sum += BitConverter.ToInt16(ManagedRaw, o) / 32768.0f;
                  } else if (IsPcm && BytesPerSample == 3) {
                    int v = (ManagedRaw[o] | (ManagedRaw[o + 1] << 8) | ((sbyte)ManagedRaw[o + 2] << 16));
                    sum += v / 8388608.0f;
                  } else if (IsPcm && BytesPerSample == 4) {
                    sum += BitConverter.ToInt32(ManagedRaw, o) / 2147483648.0f;
                  }
                }
                float s = sum * invCh;
                if (float.IsNaN(s) || float.IsInfinity(s)) s = 0f;
                if (UseLpf) s = Lpf2.Process(Lpf1.Process(s));
                MonoBuf[f] = s;
              }
            }
            while (ResampPos < n) {
              int idx = (int)ResampPos;
              float frac = (float)(ResampPos - idx);
              float val = idx == 0 ? (PrevMono + (MonoBuf[0] - PrevMono) * frac) : (MonoBuf[idx - 1] + (MonoBuf[idx] - MonoBuf[idx - 1]) * frac);
              if (val > 1f) val = 1f;
              else if (val < -1f) val = -1f;
              // Keep max ~160 ms queued to avoid unbounded drift/latency
              if (RingCount >= 2560) {
                RingRead = (RingRead + 1) % Ring16k.Length;
                RingCount--;
              }
              Ring16k[RingWrite] = val;
              RingWrite = (RingWrite + 1) % Ring16k.Length;
              RingCount++;
              ResampPos += InStep;
            }
            ResampPos -= n;
            PrevMono = MonoBuf[n - 1];
          }
        } finally {
          Capture.ReleaseBuffer(numFrames);
        }
        if (Capture.GetNextPacketSize(out packetFrames) != 0) { ok = false; break; }
      }
      return ok;
    }

    public float PopSampleOrZero() {
      if (RingCount <= 0) return 0f;
      float v = Ring16k[RingRead];
      RingRead = (RingRead + 1) % Ring16k.Length;
      RingCount--;
      return v;
    }

    public void Dispose() {
      if (Client != null) try { Client.Stop(); } catch {}
      if (ReadyEvent != null) try { ReadyEvent.Dispose(); } catch {}
      ReadyEvent = null;
      if (FormatPtr != IntPtr.Zero) try { Marshal.FreeCoTaskMem(FormatPtr); } catch {}
      FormatPtr = IntPtr.Zero;
      if (Capture != null) try { Marshal.ReleaseComObject(Capture); } catch {}
      Capture = null;
      if (Client != null) try { Marshal.ReleaseComObject(Client); } catch {}
      Client = null;
      if (Dev != null) try { Marshal.ReleaseComObject(Dev); } catch {}
      Dev = null;
    }
  }

  static string FormatAudioHResult(string stage, int hr) {
    uint u = (uint)hr;
    switch (u) {
      case 0x8889000Au:
        return "Output device is in exclusive use by another app (0x8889000A) — close exclusive-mode apps or uncheck Exclusive Mode in Windows Sound.";
      case 0x88890004u:
        return "Output device was disconnected or changed (0x88890004) — re-plug headset or switch Reference Output to Auto-Track.";
      case 0x88890017u:
        return "Windows could not open this output endpoint for loopback (0x88890017) — check Windows Sound output format and try 48 kHz.";
      default:
        return stage + " failed (0x" + u.ToString("X8") + ")";
    }
  }

  static void EmitLoopbackStatus(bool ok, bool active, string deviceId, string deviceName, string commDeviceName, int sampleRate, bool dualCapture, bool eventDriven, string error) {
    try {
      var sb = new StringBuilder();
      sb.Append("SNLB_STATUS:{\"ok\":").Append(ok ? "true" : "false")
        .Append(",\"active\":").Append(active ? "true" : "false")
        .Append(",\"deviceId\":\"").Append(EscapeJson(deviceId ?? ""))
        .Append("\",\"deviceName\":\"").Append(EscapeJson(deviceName ?? ""))
        .Append("\",\"commDeviceName\":\"").Append(EscapeJson(commDeviceName ?? ""))
        .Append("\",\"sampleRate\":").Append(sampleRate)
        .Append(",\"dualCapture\":").Append(dualCapture ? "true" : "false")
        .Append(",\"eventDriven\":").Append(eventDriven ? "true" : "false")
        .Append(",\"error\":\"").Append(EscapeJson(error ?? ""))
        .Append("\"}");
      Console.Error.WriteLine(sb.ToString());
      Console.Error.Flush();
    } catch {}
  }

  static void WriteLoopbackFrame(Stream stdout, byte[] frameBuf, short[] samples, int count) {
    // 8-byte header: 'S','N','L','B', uint16 sampleCount, uint16 srDiv100 (160 = 16 kHz)
    frameBuf[0] = 0x53; frameBuf[1] = 0x4E; frameBuf[2] = 0x4C; frameBuf[3] = 0x42;
    frameBuf[4] = (byte)(count & 0xFF);
    frameBuf[5] = (byte)((count >> 8) & 0xFF);
    frameBuf[6] = 160; frameBuf[7] = 0;
    int off = 8;
    for (int i = 0; i < count; i++) {
      short v = samples[i];
      frameBuf[off++] = (byte)(v & 0xFF);
      frameBuf[off++] = (byte)((v >> 8) & 0xFF);
    }
    stdout.Write(frameBuf, 0, off);
    stdout.Flush();
  }

  static int RunAudioLoopback(string requestedDeviceId) {
    bool keepRunning = true;
    // Exit immediately if parent Electron/Node closes stdin or crashes (zero orphaned processes)
    var stdinWatch = new Thread(() => {
      try {
        Stream sin = Console.OpenStandardInput();
        byte[] tmp = new byte[64];
        while (keepRunning) {
          int r = sin.Read(tmp, 0, tmp.Length);
          if (r <= 0) { keepRunning = false; break; }
        }
      } catch {
        keepRunning = false;
      }
    }) { IsBackground = true };
    stdinWatch.Start();

    try { Process.GetCurrentProcess().PriorityClass = ProcessPriorityClass.BelowNormal; } catch {}

    const int FRAME_SAMPLES = 160; // 10 ms @ 16 kHz
    const uint AUDCLNT_STREAMFLAGS_LOOPBACK = 0x00020000;
    const uint AUDCLNT_STREAMFLAGS_EVENTCALLBACK = 0x00040000;
    const uint AUDCLNT_BUFFERFLAGS_SILENT = 0x2;

    Stream stdout = Console.OpenStandardOutput();
    short[] outFrame = new short[FRAME_SAMPLES];
    byte[] rawPacket = new byte[8 + FRAME_SAMPLES * 2];
    bool autoTrackDefault = string.IsNullOrEmpty(requestedDeviceId);
    string pinnedDeviceId = requestedDeviceId;
    long lastDefaultCheckMs = 0;
    long lastEmitMs = MonotonicMs();
    string lastErr = "";
    int retryBackoffMs = 250;

    IMMDeviceEnumerator enumerator = null;
    try {
      Type enumType = Type.GetTypeFromCLSID(CLSID_MMDeviceEnumerator);
      enumerator = (IMMDeviceEnumerator)Activator.CreateInstance(enumType);
    } catch (Exception ex) {
      EmitLoopbackStatus(false, false, requestedDeviceId, "", "", 0, false, false, "Core Audio unavailable: " + ex.Message);
      return 1;
    }

    while (keepRunning) {
      LoopbackEndpoint primary = new LoopbackEndpoint();
      LoopbackEndpoint comm = null;
      try {
        IMMDevice dev = null;
        int hr;
        if (autoTrackDefault) {
          hr = enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 0 /* eConsole */, out dev);
        } else {
          try {
            hr = enumerator.GetDevice(requestedDeviceId, out dev);
          } catch (COMException cex) {
            hr = cex.ErrorCode;
            dev = null;
          } catch {
            hr = unchecked((int)0x80070490);
            dev = null;
          }
        }
        if (hr != 0 || dev == null) {
          if (!autoTrackDefault) {
            string fbMsg = "Pinned reference endpoint unavailable — falling back to Auto-Track (eConsole + eCommunications).";
            lastErr = fbMsg;
            EmitLoopbackStatus(false, false, pinnedDeviceId, "", "", 0, false, false, fbMsg);
            autoTrackDefault = true;
            requestedDeviceId = "";
            continue;
          }
          string errMsg = FormatAudioHResult("No active render endpoint", hr);
          if (errMsg != lastErr) {
            lastErr = errMsg;
            EmitLoopbackStatus(false, false, requestedDeviceId, "", "", 0, false, false, errMsg);
          }
          Thread.Sleep(retryBackoffMs);
          retryBackoffMs = Math.Min(2000, retryBackoffMs * 2);
          continue;
        }
        string openErr;
        if (!primary.Open(dev, AUDCLNT_STREAMFLAGS_LOOPBACK, AUDCLNT_STREAMFLAGS_EVENTCALLBACK, out openErr)) {
          if (!autoTrackDefault) {
            string fbMsg = "Pinned reference endpoint failed to open — falling back to Auto-Track (eConsole + eCommunications).";
            lastErr = fbMsg;
            EmitLoopbackStatus(false, false, primary.DeviceId, primary.DeviceName, "", 0, false, false, fbMsg);
            autoTrackDefault = true;
            requestedDeviceId = "";
            continue;
          }
          if (openErr != lastErr) {
            lastErr = openErr;
            EmitLoopbackStatus(false, false, primary.DeviceId, primary.DeviceName, "", 0, false, false, openErr);
          }
          Thread.Sleep(retryBackoffMs);
          retryBackoffMs = Math.Min(2000, retryBackoffMs * 2);
          continue;
        }

        // In auto-track mode, ALSO capture eCommunications (Discord voice chat) if it points to a different device!
        if (autoTrackDefault) {
          IMMDevice commDev = null;
          try {
            if (enumerator.GetDefaultAudioEndpoint(0 /* eRender */, 2 /* eCommunications */, out commDev) == 0 && commDev != null) {
              string cid = "";
              commDev.GetId(out cid);
              if (!string.IsNullOrEmpty(cid) && !cid.Equals(primary.DeviceId, StringComparison.OrdinalIgnoreCase)) {
                comm = new LoopbackEndpoint();
                string commErr;
                if (!comm.Open(commDev, AUDCLNT_STREAMFLAGS_LOOPBACK, AUDCLNT_STREAMFLAGS_EVENTCALLBACK, out commErr)) {
                  comm.Dispose();
                  comm = null;
                }
              } else {
                try { Marshal.ReleaseComObject(commDev); } catch {}
              }
            }
          } catch {
            if (comm != null) { comm.Dispose(); comm = null; }
          }
        }

        lastErr = "";
        retryBackoffMs = 250;
        EmitLoopbackStatus(
          true,
          true,
          primary.DeviceId,
          primary.DeviceName,
          comm != null ? comm.DeviceName : "",
          primary.SampleRate,
          comm != null,
          primary.EventDriven,
          ""
        );

        lastDefaultCheckMs = MonotonicMs();
        lastEmitMs = lastDefaultCheckMs;
        long nextEmitMs = lastEmitMs + 10;
        WaitHandle[] waitHandles = comm != null && primary.ReadyEvent != null && comm.ReadyEvent != null
          ? new WaitHandle[] { primary.ReadyEvent, comm.ReadyEvent }
          : (primary.ReadyEvent != null ? new WaitHandle[] { primary.ReadyEvent } : null);

        while (keepRunning) {
          if (!primary.Drain(AUDCLNT_BUFFERFLAGS_SILENT)) break;
          if (comm != null && !comm.Drain(AUDCLNT_BUFFERFLAGS_SILENT)) {
            comm.Dispose();
            comm = null;
          }

          // Clock 10 ms emission symmetrically from BOTH primary (eConsole) and comm (eCommunications)
          // plus a true 10 ms monotonic scheduler so Discord voice never gets throttled to 0.5-0.8x speed
          // when eConsole is idle or bursting slowly!
          long nowMs = MonotonicMs();
          if (nowMs - nextEmitMs > 60) nextEmitMs = nowMs;
          int emittedThisTick = 0;
          while (
            emittedThisTick < 3
            && (primary.RingCount >= FRAME_SAMPLES
              || (comm != null && comm.RingCount >= FRAME_SAMPLES)
              || nowMs >= nextEmitMs)
          ) {
            for (int i = 0; i < FRAME_SAMPLES; i++) {
              float s = primary.PopSampleOrZero();
              if (comm != null && comm.RingCount > 0) s += comm.PopSampleOrZero();
              if (s > 1f) s = 1f;
              else if (s < -1f) s = -1f;
              outFrame[i] = (short)(s * 32767.0f);
            }
            WriteLoopbackFrame(stdout, rawPacket, outFrame, FRAME_SAMPLES);
            emittedThisTick++;
            lastEmitMs = MonotonicMs();
            nextEmitMs += 10;
            if (nextEmitMs < lastEmitMs - 40) nextEmitMs = lastEmitMs;
            nowMs = lastEmitMs;
          }

          if (primary.RingCount < FRAME_SAMPLES && (comm == null || comm.RingCount < FRAME_SAMPLES)) {
            long waitLong = nextEmitMs - MonotonicMs();
            int waitMs = waitLong <= 1 ? 1 : (waitLong >= 8 ? 8 : (int)waitLong);
            if (waitHandles != null) {
              try { WaitHandle.WaitAny(waitHandles, waitMs); } catch { Thread.Sleep(waitMs); }
            } else {
              Thread.Sleep(waitMs);
            }
          }

          // Auto-track Windows Default Output (eConsole AND eCommunications) switching every ~1.5s
          if (autoTrackDefault && (nowMs - lastDefaultCheckMs >= 1500)) {
            lastDefaultCheckMs = nowMs;
            string nextConsoleId = "";
            string nextCommId = "";
            IMMDevice curDef = null;
            IMMDevice curComm = null;
            try {
              if (enumerator.GetDefaultAudioEndpoint(0, 0, out curDef) == 0 && curDef != null) {
                curDef.GetId(out nextConsoleId);
              }
            } catch {} finally {
              if (curDef != null) try { Marshal.ReleaseComObject(curDef); } catch {}
            }
            try {
              if (enumerator.GetDefaultAudioEndpoint(0, 2, out curComm) == 0 && curComm != null) {
                curComm.GetId(out nextCommId);
              }
            } catch {} finally {
              if (curComm != null) try { Marshal.ReleaseComObject(curComm); } catch {}
            }
            string curCommId = comm != null ? comm.DeviceId : "";
            bool consoleChanged = !string.IsNullOrEmpty(nextConsoleId) && !nextConsoleId.Equals(primary.DeviceId, StringComparison.OrdinalIgnoreCase);
            bool commDiffers = !string.IsNullOrEmpty(nextCommId) && !nextCommId.Equals(nextConsoleId, StringComparison.OrdinalIgnoreCase);
            string expectedCommId = commDiffers ? nextCommId : "";
            if (consoleChanged || !expectedCommId.Equals(curCommId, StringComparison.OrdinalIgnoreCase)) {
              break; // Seamlessly re-open endpoints on the new eConsole / eCommunications configuration
            }
          }
        }
      } catch (Exception ex) {
        if (ex.Message != lastErr) {
          lastErr = ex.Message;
          EmitLoopbackStatus(false, false, primary.DeviceId, primary.DeviceName, "", 0, false, false, ex.Message);
        }
        Thread.Sleep(retryBackoffMs);
        retryBackoffMs = Math.Min(2000, retryBackoffMs * 2);
      } finally {
        if (comm != null) comm.Dispose();
        primary.Dispose();
      }
    }

    if (enumerator != null) try { Marshal.ReleaseComObject(enumerator); } catch {}
    return 0;
  }

  public static int Main(string[] args) {
    if (args != null && args.Length > 0) {
      bool wantWuLock = false;
      bool wantBenchDisk = false;
      string benchPath = null;
      int benchSizeMb = 64;
      var checkProcs = new List<string>();
      var checkSvcs = new List<string>();

      for (int i = 0; i < args.Length; i++) {
        string arg = (args[i] ?? "").Trim();
        if (arg.Equals("--list-render-devices", StringComparison.OrdinalIgnoreCase)) {
          return ListRenderDevicesOneShot();
        }
        if (arg.Equals("--audio-loopback", StringComparison.OrdinalIgnoreCase)) {
          string reqDev = null;
          if (i + 1 < args.Length && args[i + 1].Equals("--device-id", StringComparison.OrdinalIgnoreCase) && i + 2 < args.Length) {
            reqDev = args[i + 2];
          }
          return RunAudioLoopback(reqDev);
        }
        if (arg.Equals("--trim-ram", StringComparison.OrdinalIgnoreCase)) {
          return TrimWorkingSetsOneShot();
        }
        if (arg.Equals("--notify-shell-change", StringComparison.OrdinalIgnoreCase)) {
          SHChangeNotify(SHCNE_ASSOCCHANGED, 0, IntPtr.Zero, IntPtr.Zero);
          return 0;
        }
        if (arg.Equals("--check-wu-lock", StringComparison.OrdinalIgnoreCase)) {
          wantWuLock = true;
          continue;
        }
        if (arg.Equals("--check-procs", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          checkProcs.AddRange(ParseCsvArg(args[++i]));
          continue;
        }
        if (arg.Equals("--check-services", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          checkSvcs.AddRange(ParseCsvArg(args[++i]));
          continue;
        }
        if (arg.Equals("--bench-disk-unbuffered", StringComparison.OrdinalIgnoreCase)) {
          wantBenchDisk = true;
          continue;
        }
        if (arg.Equals("--path", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          benchPath = args[++i];
          continue;
        }
        if (arg.Equals("--size-mb", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length) {
          int parsed;
          if (int.TryParse(args[++i], NumberStyles.Integer, CultureInfo.InvariantCulture, out parsed)) {
            benchSizeMb = parsed;
          }
          continue;
        }
      }

      if (wantBenchDisk) {
        return RunUnbufferedDiskBenchmark(benchPath, benchSizeMb);
      }
      if (wantWuLock) {
        if (checkProcs.Count == 0) checkProcs.AddRange(new[] { "TiWorker", "TrustedInstaller", "MoUsoCoreWorker" });
        if (checkSvcs.Count == 0) checkSvcs.AddRange(new[] { "wuauserv", "UsoSvc", "BITS", "DoSvc" });
        return RunCheckOneShot(checkProcs, checkSvcs, true);
      }
      if (checkProcs.Count > 0 || checkSvcs.Count > 0) {
        return RunCheckOneShot(checkProcs, checkSvcs, false);
      }
    }

    try { Process.GetCurrentProcess().PriorityClass = ProcessPriorityClass.BelowNormal; } catch {}

    ReapOrphanedTraceSessions();
    SampleOsCpuUsage();

    var stdinThread = new Thread(StdinLoop) { IsBackground = true };
    stdinThread.Start();

    var winEventThread = new Thread(WinEventLoop) { IsBackground = true };
    winEventThread.Start();

    var bwThread = new Thread(BwLoop) { IsBackground = true };
    bwThread.Start();

    try {
      while (_running) {
        if (_wantHw) {
          EmitStdoutLine(ReadHardwareLine());
          AssertHudTopmostNative();
          _wakeEvent.WaitOne(_intervalMs);
        } else {
          // WinEventLoop already enforces topmost on focus/move events; avoid waking 1Hz in tray idle mode
          _wakeEvent.WaitOne(5000);
        }
      }
    } finally {
      _bwWakeEvent.Set();
      StopWinEventLoop();
      EtwAppBwTracker.StopSession();
      EtwFpsTracker.StopSession();
      ShutdownNvml();
      ShutdownAmdAdl();
      foreach (var c in _pdhGpuCounterMap.Values) {
        try { c.Dispose(); } catch {}
      }
      _pdhGpuCounterMap.Clear();
      foreach (var c in _pdhThermCounters) {
        try { c.Dispose(); } catch {}
      }
    }
    return 0;
  }
}
