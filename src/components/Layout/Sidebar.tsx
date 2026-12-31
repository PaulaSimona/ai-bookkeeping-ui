import { type FC, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '@/store/store';
import logoSvg from '@/assets/logo.svg';
import { removeAuth } from '@/utils/auth';
import { revokeRefreshToken } from '@/utils/api';
import { setUser, setInProgress } from '@/store/features/authSlice';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { useEstimatesMenu } from '@/hooks/useConstructionStatus';
import { useStaffMe } from '@/hooks/useStaffMe';
import { WhenSchedule } from '@/views/accounting/schedule/WhenSchedule';
import { MENU_ID, MenuCloseButton, menuAsideClass, trapMenuTab } from './PhoneMenu';

// S98 G61 (AM-447, Paula's Tier 1 exception 2026-12-26): AppShell owns the
// phone drawer's state; the <aside> below is the drawer under 768 px and the
// menu exactly as before from 768 px up (PhoneMenu.tsx). Mounted once.
interface MenuProps {
  menuOpen?: boolean;
  onCloseMenu?: () => void;
}

// Heroicons outline paths (24×24 viewBox, stroke)
const Icon: FC<{ path: string }> = ({ path }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.6}
    stroke="currentColor"
    className="w-[18px] h-[18px] shrink-0"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d={path} />
  </svg>
);

const ICONS = {
  faq: 'M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z',
  reviewer:
    'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4',
  agentReview:
    'M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.456-2.456L14.25 6l1.035-.259a3.375 3.375 0 002.456-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z',
  dashboard: 'M3 3h7v7H3V3zm11 0h7v7h-7V3zM3 14h7v7H3v-7zm11 0h7v7h-7v-7z',
  documents:
    'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z',
  ledger:
    'M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25',
  workbook:
    'M3 10h18M3 14h18M10 3v18M6 3h12a3 3 0 013 3v12a3 3 0 01-3 3H6a3 3 0 01-3-3V6a3 3 0 013-3z',
  reports:
    'M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z',
  settings:
    'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065zM15 12a3 3 0 11-6 0 3 3 0 016 0z',
  taxProfile:
    'M9 14.25l6-6m4.5-3.493V21.75l-3.75-1.5-3.75 1.5-3.75-1.5-3.75 1.5V4.757c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0c1.1.128 1.907 1.077 1.907 2.185zM9.75 9h.008v.008H9.75V9zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 4.5h.008v.008h-.008V13.5zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z',
  bank:
    'M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z',
  support:
    'M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z',
  feedback:
    'M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z',
  logout:
    'M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3 0l3-3m0 0l-3-3m3 3H9',
  internalConsole:
    'M6.75 7.5l3 2.25-3 2.25m4.5 0h3m-9 8.25h13.5A2.25 2.25 0 0021 18V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v12a2.25 2.25 0 002.25 2.25z',
};

const NAV_MAIN = [
  { to: '/dashboard', label: 'Dashboard',          icon: ICONS.dashboard },
  { to: '/documents', label: 'Documents',          icon: ICONS.documents },
  { to: '/workbook',  label: 'Workbook',           icon: ICONS.workbook  },
  { to: '/reports',   label: 'Reports',            icon: ICONS.reports   },
  { to: '/settings',  label: 'Settings',           icon: ICONS.settings  },
];

const NAV_BOTTOM = [
  { to: '/feedback', label: 'Feedback', icon: ICONS.feedback },
  { to: '/support',  label: 'Support',  icon: ICONS.support  },
];

const NavItem: FC<{ to: string; label: string; icon: string; end?: boolean }> = ({
  to, label, icon, end = false,
}) => (
  <NavLink
    to={to}
    end={end}
    className={({ isActive }) =>
      `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
        isActive
          ? 'bg-[#0066FF] text-white'
          : 'text-white/60 hover:text-white hover:bg-white/8'
      }`
    }
  >
    <Icon path={icon} />
    {label}
  </NavLink>
);

// Discreet entry point into the internal staff console (R-S27-E). Fires
// useStaffMe once on mount; renders the nav item ONLY for active staff (200) and
// nothing for everyone else (404/401) — a non-staff client tree is unchanged.
// Never reads User.is_staff / is_superuser; identity is the StaffProfile endpoint.
const InternalConsoleLink: FC = () => {
  const { staff } = useStaffMe();
  if (!staff) return null;
  return <NavItem to="/internal/queue" label="Internal console" icon={ICONS.internalConsole} />;
};

// Confirmation dialog — styled to match the dark navy sidebar
const LogoutDialog: FC<{ onConfirm: () => void; onCancel: () => void }> = ({ onConfirm, onCancel }) => (
  <>
    {/* Backdrop */}
    <div className="fixed inset-0 bg-black/50 z-50" onClick={onCancel} />
    {/* Dialog */}
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="bg-[#0A1628] border border-white/10 rounded-xl shadow-2xl w-full max-w-xs p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-lg bg-white/8 flex items-center justify-center shrink-0">
            <Icon path={ICONS.logout} />
          </div>
          <h3 className="text-sm font-semibold text-white">Log out</h3>
        </div>

        <p className="text-sm text-white/60 mb-6 leading-relaxed">
          Are you sure you want to log out?
        </p>

        <div className="flex gap-2">
          <button
            onClick={onCancel}
            className="flex-1 rounded-lg border border-white/15 px-4 py-2 text-sm font-medium text-white/70 hover:text-white hover:border-white/30 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-lg bg-white/10 hover:bg-white/15 px-4 py-2 text-sm font-semibold text-white transition-colors"
          >
            Log out
          </button>
        </div>
      </div>
    </div>
  </>
);

// ── Accountant persona sidebar (§14, Session-25 Phase E) ──────────────────────
// Rendered INSTEAD of the owner/Tier-1 nav when the active membership role is
// accountant. Shares the design system + primitives (Icon / NavItem /
// LogoutDialog) but is a distinct surface: a CLIENT switcher card above the four
// accountant nav items. The owner/Tier-1 <Sidebar> return below is untouched.

const ACCOUNTANT_ADJUST_ICON = 'M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z';
const ACCOUNTANT_CLOSE_ICON =
  'M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z';

const ACCOUNTANT_NAV = [
  { to: '/accountant/ledger',          label: 'Ledger',         icon: ICONS.ledger },
  { to: '/accountant/adjustments/new', label: 'New adjustment', icon: ACCOUNTANT_ADJUST_ICON },
  { to: '/accountant/reports',         label: 'Reports',        icon: ICONS.reports },
  { to: '/accountant/close',           label: 'Period close',   icon: ACCOUNTANT_CLOSE_ICON },
];

// Client switcher card: shows the active client's display name and, when the
// accountant serves more than one, a "+ N other clients" line + a dropdown to
// switch. Switching persists per-user and re-scopes every /api/accounting/* call.
const ClientSwitcher: FC = () => {
  const { memberships, activeOrg, setActiveOrgId } = useOrgContext();
  const [open, setOpen] = useState(false);
  const others = memberships.length - 1;
  const canSwitch = memberships.length > 1;

  return (
    <div className="px-3 pt-4">
      <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-white/30">
        Client
      </p>
      <button
        type="button"
        onClick={() => canSwitch && setOpen((v) => !v)}
        className={`w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-left transition-colors ${
          canSwitch ? 'hover:bg-white/10 cursor-pointer' : 'cursor-default'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-semibold text-white">
            {activeOrg?.org_name ?? 'Select a client'}
          </span>
          {canSwitch && (
            <svg
              xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
              strokeWidth={1.8} stroke="currentColor"
              className={`h-4 w-4 shrink-0 text-white/50 transition-transform ${open ? 'rotate-180' : ''}`}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
            </svg>
          )}
        </div>
        {others > 0 && (
          <span className="mt-0.5 block text-[11px] text-white/40">
            +{others} other client{others === 1 ? '' : 's'}
          </span>
        )}
      </button>

      {open && canSwitch && (
        <div className="mt-1 space-y-0.5 rounded-lg border border-white/10 bg-[#0A1628] p-1">
          {memberships.map((m) => (
            <button
              key={m.org_id}
              type="button"
              onClick={() => { setActiveOrgId(m.org_id); setOpen(false); }}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-sm transition-colors ${
                m.org_id === activeOrg?.org_id
                  ? 'bg-white/10 text-white'
                  : 'text-white/60 hover:bg-white/8 hover:text-white'
              }`}
            >
              <span className="truncate">{m.org_name}</span>
              {m.org_id === activeOrg?.org_id && (
                <svg
                  xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
                  strokeWidth={2} stroke="currentColor" className="h-4 w-4 shrink-0"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
                </svg>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const AccountantSidebar: FC<MenuProps> = ({ menuOpen = false, onCloseMenu }) => {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  const confirmLogout = async () => {
    try {
      await revokeRefreshToken();
    } finally {
      removeAuth();
      dispatch(setUser(null));
      dispatch(setInProgress(false));
      navigate('/login', { replace: true });
    }
  };

  return (
    <>
      <aside id={MENU_ID} className={menuAsideClass(menuOpen)} onKeyDown={menuOpen && !showLogoutDialog ? trapMenuTab : undefined}>
        {/* S98 G61: the drawer's close button (phone only, display:none from 768 px). */}
        <MenuCloseButton onClose={onCloseMenu} />
        {/* Logo — shared with the owner sidebar. */}
        <div className="flex flex-col gap-1.5 px-5 py-4 border-b border-white/10">
          <img src={logoSvg} alt="AI Bookkeeping" className="h-[30px] w-auto" />
          <span className="self-start bg-amber-500 text-white text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded">
            Beta
          </span>
        </div>

        {/* Client switcher (accountant-only). */}
        <ClientSwitcher />

        {/* Accountant nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {ACCOUNTANT_NAV.map(({ to, label, icon }) => (
            <NavItem key={to} to={to} label={label} icon={icon} />
          ))}
        </nav>

        {/* Bottom nav — shared with the owner sidebar (Feedback / Support / Log out). */}
        <div className="px-3 pb-4 border-t border-white/10 pt-3 space-y-0.5">
          {/* Staff-only entry point (R-S27-E) — renders null for non-staff. */}
          <InternalConsoleLink />
          {NAV_BOTTOM.map(({ to, label, icon }) => (
            <NavItem key={to} to={to} label={label} icon={icon} />
          ))}
          <button
            onClick={() => setShowLogoutDialog(true)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:text-white hover:bg-white/8 transition-colors"
          >
            <Icon path={ICONS.logout} />
            Log out
          </button>
        </div>
      </aside>

      {showLogoutDialog && (
        <LogoutDialog
          onConfirm={confirmLogout}
          onCancel={() => setShowLogoutDialog(false)}
        />
      )}
    </>
  );
};

export const Sidebar: FC<MenuProps> = ({ menuOpen = false, onCloseMenu }) => {
  const navigate  = useNavigate();
  const dispatch  = useDispatch();
  const auth      = useSelector((s: RootState) => s.auth);
  const { activeRole, memberships } = useOrgContext();
  // J1c-1 (D-J1C-1): whether Projects is on for the active org. Read from the
  // shared value; this component makes no call of its own.
  const { projectsOn } = useProjectSettings();
  // CON-3U (AM-495 I): "Estimates" for the owner of a business with
  // construction on; read from the shared construction settings read, which
  // asks for it only for an owner whose Projects is on.
  const estimatesOn = useEstimatesMenu();
  // Accountant persona: the active membership is an accountant, OR (multi-client
  // accountant with no selection yet) every membership is accountant — so the
  // switcher shows before an org is picked. A pure owner is never the accountant
  // persona and keeps the owner/Tier-1 sidebar below byte-for-byte.
  const isAccountantPersona =
    activeRole === 'accountant' ||
    (memberships.length > 0 && memberships.every((m) => m.role === 'accountant'));
  // §21 entitlement flag (D-21-3) — same derivation shape as the staff flags;
  // wired into the Tier 2 nav block + single-Documents rule in D-21-5.
  const hasTier2 = auth.user?.user?.has_tier2 ?? auth.user?.has_tier2 ?? false;
  const [showLogoutDialog, setShowLogoutDialog] = useState(false);

  const confirmLogout = async () => {
    try {
      // Revoke the refresh token server-side (blacklist) before dropping it.
      await revokeRefreshToken();
    } finally {
      // Local cleanup always runs — logout must never strand the user.
      removeAuth();
      dispatch(setUser(null));
      dispatch(setInProgress(false));
      navigate('/login', { replace: true });
    }
  };

  // Accountant persona swaps in a wholly separate sidebar; the owner/Tier-1
  // return below is byte-preserved (S98 G61: but for the phone drawer's id,
  // classes, Tab loop and close button on the <aside>). S98 G61b (R-1): no Tab
  // loop while the logout question is up, in both menus: the question is drawn
  // beside the <aside>, so one Tab from "Log out" reaches its "Cancel".
  if (isAccountantPersona) return <AccountantSidebar menuOpen={menuOpen} onCloseMenu={onCloseMenu} />;

  return (
    <>
      <aside id={MENU_ID} className={menuAsideClass(menuOpen)} onKeyDown={menuOpen && !showLogoutDialog ? trapMenuTab : undefined}>
        {/* S98 G61: the drawer's close button (phone only, display:none from 768 px). */}
        <MenuCloseButton onClose={onCloseMenu} />
        {/* Logo */}
        <div className="flex flex-col gap-1.5 px-5 py-4 border-b border-white/10">
          <img src={logoSvg} alt="AI Bookkeeping" className="h-[30px] w-auto" />
          <span className="self-start bg-amber-500 text-white text-[9px] font-bold uppercase tracking-widest px-1.5 py-0.5 rounded">
            Beta
          </span>
        </div>

        {/* Main nav */}
        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {/* Tier 2 user features — §21 entitlement gate (D-21-5); §14 D-14C-6
              nav order. The Tier 2 group renders BEFORE the surviving NAV_MAIN
              items, so the on-screen order for a hasTier2 user is:
              Dashboard · Documents · Ledger · Clients · Suppliers · Invoices ·
              Reports · Taxes · Bank Transactions · Settings — Settings being
              the only NAV_MAIN entry the filter below leaves standing. Stays in
              the main-nav group (no divider).

              O-S62-1b: Tax Profile and Cards were REMOVED from this group. Both
              surfaces are reached from Settings (Tax profile tab; Bank &
              integrations → Manage cards) and both ROUTES remain registered in
              App.tsx — this removed nav entries, not routes. */}
          {hasTier2 && (
            <>
              <NavItem to="/accounting/dashboard" label="Dashboard" icon={ICONS.dashboard} />
              <NavItem to="/accounting/documents" label="Documents" icon={ICONS.documents} />
              <NavItem to="/accounting/ledger" label="Ledger" icon={ICONS.ledger} />
              {/* 14-C-2b (D-14C-6 amendment): Clients + Suppliers after Ledger.
                  Glyph paths inlined (people / archive-box) so the entire
                  addition stays inside this hasTier2 && guard. */}
              <NavItem to="/accounting/clients" label="Clients" icon="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
              <NavItem to="/accounting/suppliers" label="Suppliers" icon="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m8.25 3v6.75m0 0l-3-3m3 3l3-3M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
              {/* §INV (S41): Invoices after Suppliers (invoices ⇄ clients). */}
              <NavItem to="/accounting/invoices" label="Invoices" icon="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
              {/* CON-3U (AM-495 I): Estimates between Invoices and Projects,
                  only for the owner while construction is on. */}
              {estimatesOn && (
                <NavItem to="/accounting/estimates" label="Estimates" icon="M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5M9 11.25v1.5M12 9v3.75m3-6v6.75" />
              )}
              <WhenSchedule><NavItem to="/construction/schedule" label="Schedule" icon="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5" /></WhenSchedule>
              {/* J1c-1 (D-J1C-1): Projects after Invoices, only while Projects is
                  on. Glyph path inlined (briefcase) so the addition stays inside
                  this same hasTier2 && guard. */}
              {projectsOn && (
                <NavItem to="/accounting/projects" label="Projects" icon="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z" />
              )}
              {/* 14-C-3 (D-14C-6 amendment): Reports + Taxes after Suppliers.
                  Glyph paths inlined (chart-bar / receipt-percent) so the entire
                  addition stays inside this same hasTier2 && guard. */}
              <NavItem to="/accounting/reports" label="Reports" icon="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
              <NavItem to="/accounting/taxes" label="Taxes" icon="M9 14.25l6-6m4.5-3.493V21.75l-3.75-1.5-3.75 1.5-3.75-1.5-3.75 1.5V4.757c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0111.186 0c1.1.128 1.907 1.077 1.907 2.185zM9.75 9h.008v.008H9.75V9zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm4.125 4.5h.008v.008h-.008V13.5zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
              {/* S43 O-S43-2 v2: Business identity absorbed into the unified
                  Settings → Business profile surface; standalone nav removed. */}
              <NavItem to="/accounting/bank-connections" label="Bank Transactions" icon={ICONS.bank} />
            </>
          )}
          {/* One "Documents" + one "Dashboard" per user (§21 D-21-5, §14 D-14B-6):
              the Tier 1 Documents and Dashboard entries are hidden for Tier 2
              users, who get the Tier 2 equivalents above. hasTier2=false renders
              NAV_MAIN byte-identically to today — the Tier 2 block above
              collapses to nothing and this filter predicate collapses to
              !(false) = keep-all, so the map output is unchanged. */}
          {NAV_MAIN.filter((item) => !(hasTier2 && (item.to === '/documents' || item.to === '/dashboard' || item.to === '/reports' || item.to === '/workbook'))).map(({ to, label, icon }) => (
            <NavItem key={to} to={to} label={label} icon={icon} />
          ))}
        </nav>

        {/* Resources */}
        <div className="px-3 py-2 border-t border-white/10">
          <p className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-white/30">
            Resources
          </p>
          <NavItem to="/faq"  label="FAQ"  icon={ICONS.faq}  />
        </div>

        {/* Bottom nav */}
        <div className="px-3 pb-4 border-t border-white/10 pt-3 space-y-0.5">
          {/* Staff-only entry point (R-S27-E) — renders null for non-staff. */}
          <InternalConsoleLink />
          {NAV_BOTTOM.map(({ to, label, icon }) => (
            <NavItem key={to} to={to} label={label} icon={icon} />
          ))}

          <button
            onClick={() => setShowLogoutDialog(true)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-white/60 hover:text-white hover:bg-white/8 transition-colors"
          >
            <Icon path={ICONS.logout} />
            Log out
          </button>
        </div>
      </aside>

      {showLogoutDialog && (
        <LogoutDialog
          onConfirm={confirmLogout}
          onCancel={() => setShowLogoutDialog(false)}
        />
      )}
    </>
  );
};
