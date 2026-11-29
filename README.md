# PC Cleaner & Network Suite Pro

A unified, high-performance Windows desktop application combining CCleaner-style system and browser maintenance with advanced Network Troubleshooting and DNS Management (Cloudflare IPv4/IPv6, NextDNS profiles, and automatic DHCP restoration).

---

## Key Features & Tabs

### 1. General PC Cleaning
- **User Temporary Files:** Purges `%TEMP%` and `%LOCALAPPDATA%\Temp`.
- **Windows System Temp:** Purges `C:\Windows\Temp`.
- **Recycle Bin:** Queries total recyclable size and empties the bin.
- **Thumbnail Cache:** Cleans `thumbcache_*.db` and icon caches.
- **Recent Items & JumpLists:** Clears recent document shortcuts and taskbar jump lists.
- **Crash Dumps & Minidumps:** Deletes `C:\Windows\Minidump`, `MEMORY.DMP`, and user crash reports.
- **Windows Log Files:** Cleans accumulated `.log` files in Windows directories.
- **Windows Error Reporting (WER):** Cleans queued diagnostic telemetry dumps.
- **Clipboard:** Flushes system memory clipboard.
- **Two-Phase Workflow:** Click **Analyze** to calculate recoverable space, toggle individual categories, and click **Clean Now**.

### 2. System-Only Windows Cleaning
- **Windows Update Cache:** Cleans downloaded update installation files in `C:\Windows\SoftwareDistribution\Download`.
- **Delivery Optimization:** Removes P2P update parts and delivery caches.
- **Windows Prefetch:** Purges `C:\Windows\Prefetch` application trace files.
- **Windows Defender Scans:** Clears historical scan records and detection caches.
- **Windows Event Logs:** Safely clears Application, System, and Security event logs via `wevtutil`.
- **DISM Component Store (WinSxS):** Analyzes and cleans superseded OS packages (`Dism.exe /online /Cleanup-Image /StartComponentCleanup`).

### 3. Browser Cleaning
- **Multi-Browser Support:** Google Chrome, Microsoft Edge, Brave Browser, and Mozilla Firefox.
- **Granular Category Toggles:**
  - Cache, Code Cache & GPU Cache (enabled by default)
  - Browsing History & Download History (optional)
  - Cookies & Active Sessions (with sign-out warning)
- **Active Process Detection:** Alerts you if a browser is currently open to prevent file lock errors (`EBUSY`).

### 4. PC Optimisation Tools
- **Instant RAM Working Set Flush:** Uses Windows `EmptyWorkingSet` kernel API to immediately release idle process memory back to the OS.
- **Windows Startup Manager:** Inspects `HKCU`, `HKLM`, and Startup folders; lets you view and disable unnecessary auto-starting apps to boost boot speed.
- **Windows Services Optimizer:** Curated list of non-essential telemetry and background services (`DiagTrack`, `dmwappushservice`, `SysMain`, `RetailDemo`, `Fax`, `Xbox`) with 1-click safe debloat.
- **Storage Drive Space Visualizer:** Visual capacity bars and percentages across all drives (`C:`, `D:`, etc.).

### 5. Network Troubleshooter (Matching Reference Design)
1. **Flush DNS Resolver Cache:** `ipconfig /flushdns` (purges outdated or corrupt DNS lookup records).
2. **Release & Renew IP Address:** `ipconfig /release && ipconfig /renew` (negotiates fresh local IP lease from your router).
3. **Reset Winsock Catalog:** `netsh winsock reset` (restores Windows network socket API to clean defaults).
4. **Reset TCP/IP Protocol Stack:** `netsh int ip reset` (rewrites core TCP/IP stack registry keys).
5. **Clear ARP Address Cache:** `netsh interface ip delete arpcache` (purges local ARP gateway table).
- **Run All 5 Fixes:** One-click batch runner to execute the full recovery routine.
- **Network Adapter & IP Diagnostics:** Live detection of active adapter, Local IPv4, Default Gateway, Active DNS, MAC Address, Link Speed, and Public IP.
- **Live Ping Probe:** Tests latency (ms) and packet loss (%) against Gateway Router, Cloudflare (`1.1.1.1`), and Google (`8.8.8.8`).

### 6. DNS Profile Changer
- **Cloudflare Default Preset:** One-click setup for Cloudflare DNS on both:
  - **IPv4:** `1.1.1.1`, `1.0.0.1`
  - **IPv6:** `2606:4700:4700::1111`, `2606:4700:4700::1001`
- **NextDNS & Custom Profiles:**
  - Enter custom profile name, NextDNS configuration ID, and custom IPv4 & IPv6 addresses.
  - Profiles are automatically saved in local configuration so you can switch between profiles anytime.
- **Turn Off All DNS Profiles & Revert to Default:**
  - One-click button: Resets network adapter back to automatic DHCP configuration from your router on both IPv4 and IPv6, and automatically flushes the DNS cache.
- **Real-Time Active DNS Status:** Live indicator on the selected adapter showing which DNS server is currently resolving queries.

---

## How to Run

### Quick Start (One-Click)
- **Standard Launch:** Double-click `Launch-App.bat`.
- **Administrator Launch (Recommended):** Right-click `Launch-As-Admin.bat` and select **Run as Administrator** (enables full access to Winsock reset, IP renewal, TCP/IP stack rewrite, and system-level folder purges).

### Command Line
```bash
# Install dependencies (already completed)
npm install

# Start the application
npm start

# Run in live developer mode with hot reload
npm run dev
```

### Building a Standalone Executable
To package the app into a standalone portable `.exe`:
```bash
npm run dist:portable
```
The output executable will be placed in the `release/` directory.

---

## Technical Architecture
- **Runtime:** Node.js + Electron
- **Frontend:** React 19 + Tailwind CSS v4 + Lucide Icons + Vite
- **Privilege Handling:** UAC elevation badge + automatic `runas` elevation spawner + `highestAvailable` executable manifest.
