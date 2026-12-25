import React, { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import Icon3D from '../Icon3D';

export default function DnsProfileModal({
  isOpen,
  editingProfileId,
  profileForm,
  setProfileForm,
  profileFormError,
  setProfileFormError,
  onClose,
  onApplyPresetTemplate,
  onProfileIdChange,
  onSaveProfile
}) {
  const uid = useId();
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        try { dialog.showModal(); } catch { dialog.setAttribute('open', ''); }
      }
    } else if (dialog.open) {
      dialog.returnValue = '';
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    const handleClose = () => {
      dialog.returnValue = '';
      if (isOpen) onClose?.();
    };
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-label={editingProfileId ? 'Edit Private DNS Profile' : 'Add New Private DNS Profile'}
      className="sn-modal-dialog chrono-popover max-w-xl w-[min(36rem,calc(100vw-2rem))] max-h-[88vh] p-0 text-slate-100 overflow-hidden rounded-2xl border-t-2 border-t-[#ff5500] shadow-[0_24px_70px_rgba(0,0,0,0.92)] m-auto"
    >
      <div className="flex flex-col max-h-[88vh]">
        {/* Pinned Header */}
        <div className="px-5 py-4 flex items-center justify-between border-b border-white/[0.08] shrink-0">
          <div className="flex items-center space-x-2.5 min-w-0">
            <Icon3D name="dns" size={28} active />
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-white uppercase tracking-wider font-sans truncate">
                {editingProfileId ? 'Edit Private DNS Profile' : 'Add New Private DNS Profile'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Configure custom DoH endpoints and private IP resolvers.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close DNS profile modal"
            className="p-1 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-widest block">
              QUICK-FILL PROVIDER TEMPLATE:
            </label>
            <div className="grid grid-cols-4 gap-2">
              {['NextDNS', 'ControlD', 'AdGuard', 'Custom'].map((prov) => (
                <button
                  key={prov}
                  type="button"
                  onClick={() => onApplyPresetTemplate(prov)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-mono font-bold transition cursor-pointer ${
                    profileForm.provider === prov || (prov === 'ControlD' && profileForm.provider === 'Control D')
                      ? 'bg-[#ff5500]/20 border border-[#ff5500] text-white shadow-[0_0_10px_rgba(255,85,0,0.3)]'
                      : 'chrono-btn-subtle text-slate-300'
                  }`}
                >
                  {prov === 'ControlD' ? 'Control D' : prov}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 font-mono text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor={`${uid}-name`} className="text-slate-400 text-[11px]">Profile Name *</label>
                <input
                  id={`${uid}-name`}
                  type="text"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. My NextDNS Home"
                  className="w-full sn-input rounded-xl px-3 py-2"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor={`${uid}-id`} className="text-slate-400 text-[11px]">Profile / Account ID</label>
                <input
                  id={`${uid}-id`}
                  type="text"
                  value={profileForm.profileId}
                  onChange={(e) => onProfileIdChange(e.target.value)}
                  placeholder="e.g. abc123 or p0"
                  className="w-full sn-input rounded-xl px-3 py-2 text-[#ff5500] font-bold"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={`${uid}-ipv4-1`} className="text-slate-400 text-[11px]">IPv4 DNS Resolvers (Primary / Secondary)</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id={`${uid}-ipv4-1`}
                  type="text"
                  value={profileForm.ipv4Primary}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ipv4Primary: e.target.value }))}
                  placeholder="45.90.28.0"
                  aria-label="Primary IPv4 DNS resolver"
                  className="sn-input rounded-xl px-3 py-2"
                />
                <input
                  id={`${uid}-ipv4-2`}
                  type="text"
                  value={profileForm.ipv4Secondary}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ipv4Secondary: e.target.value }))}
                  placeholder="45.90.30.0"
                  aria-label="Secondary IPv4 DNS resolver"
                  className="sn-input rounded-xl px-3 py-2"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={`${uid}-ipv6-1`} className="text-slate-400 text-[11px]">IPv6 DNS Resolvers (Primary / Secondary)</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  id={`${uid}-ipv6-1`}
                  type="text"
                  value={profileForm.ipv6Primary}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ipv6Primary: e.target.value }))}
                  placeholder="2a07:a8c0::11:f272"
                  aria-label="Primary IPv6 DNS resolver"
                  className="sn-input rounded-xl px-3 py-2 text-[11px]"
                />
                <input
                  id={`${uid}-ipv6-2`}
                  type="text"
                  value={profileForm.ipv6Secondary}
                  onChange={(e) => setProfileForm(prev => ({ ...prev, ipv6Secondary: e.target.value }))}
                  placeholder="2a07:a8c1::11:f272"
                  aria-label="Secondary IPv6 DNS resolver"
                  className="sn-input rounded-xl px-3 py-2 text-[11px]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor={`${uid}-doh`} className="text-slate-400 text-[11px] flex items-center justify-between">
                <span>Windows 11 Native DoH Template URL</span>
                <span className="text-[#ff5500] text-[10px]">Encrypted</span>
              </label>
              <input
                id={`${uid}-doh`}
                type="text"
                value={profileForm.doh}
                onChange={(e) => setProfileForm(prev => ({ ...prev, doh: e.target.value }))}
                placeholder="https://dns.nextdns.io/your-profile-id"
                className="w-full sn-input rounded-xl px-3 py-2 text-emerald-300"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${uid}-linkip`} className="text-slate-400 text-[11px]">Dynamic Linked IP Sync URL (Optional)</label>
              <input
                id={`${uid}-linkip`}
                type="text"
                value={profileForm.linkIpUrl}
                onChange={(e) => setProfileForm(prev => ({ ...prev, linkIpUrl: e.target.value }))}
                placeholder="https://link-ip.nextdns.io/your-id/your-secret"
                className="w-full sn-input rounded-xl px-3 py-2 text-cyan-300"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor={`${uid}-desc`} className="text-slate-400 text-[11px]">Description / Tags</label>
              <input
                id={`${uid}-desc`}
                type="text"
                value={profileForm.description}
                onChange={(e) => setProfileForm(prev => ({ ...prev, description: e.target.value }))}
                placeholder="e.g. NextDNS with strict ad-blocking"
                className="w-full sn-input rounded-xl px-3 py-2"
              />
            </div>
          </div>

          {profileFormError && (
            <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 text-xs font-mono">
              {profileFormError}
            </div>
          )}
        </div>

        {/* Pinned Action Footer — Always Visible Without Scrolling */}
        <div className="px-5 py-3.5 flex items-center justify-end space-x-3 border-t border-white/[0.08] bg-black/35 shrink-0">
          <button
            type="button"
            onClick={() => {
              setProfileFormError('');
              onClose();
            }}
            className="px-4 py-2 rounded-xl chrono-btn-subtle text-xs font-mono font-bold text-slate-300 transition cursor-pointer"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={onSaveProfile}
            className="px-5 py-2 rounded-xl chrono-btn text-xs font-mono font-bold uppercase tracking-wider transition cursor-pointer"
          >
            SAVE PROFILE
          </button>
        </div>
      </div>
    </dialog>
  );
}
