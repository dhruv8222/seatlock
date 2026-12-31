import { CalendarDays, House, LayoutDashboard, ScanLine, Ticket, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { loginLink } from '../nextPath.js';
import Avatar from './Avatar.jsx';

// Creating or editing an event is organizer work, so it lights up "My events"
// rather than "Events".
const isManagePath = (path) => path.startsWith('/my-events') || path === '/events/new' || path.endsWith('/edit');

// Which links this person sees. Organizers get "Manage", volunteers "Scan".
// `active` says when a link is the current page.
function linksFor(user) {
  const links = [
    { to: '/', text: 'Home', icon: House, active: (path) => path === '/' },
    { to: '/events', text: 'Events', icon: CalendarDays, active: (path) => path.startsWith('/events') && !isManagePath(path) },
    { to: '/bookings', text: 'Tickets', icon: Ticket, active: (path) => path.startsWith('/bookings') },
  ];
  if (user?.role === 'organizer') links.push({ to: '/my-events', text: 'Manage', icon: LayoutDashboard, desktopText: 'My events', active: isManagePath });
  if (user?.role === 'organizer' || user?.role === 'volunteer') {
    links.push({ to: '/check-in', text: 'Scan', icon: ScanLine, desktopText: 'Check-in', organizerHidesOnPhone: user.role === 'organizer', active: (path) => path === '/check-in' });
  }
  return links;
}

// A nav link that tells screen readers (aria-current) and CSS (.active) it is the current page.
function NavItem({ to, current, children }) {
  return (
    <Link to={to} className={current ? 'active' : undefined} aria-current={current ? 'page' : undefined}>
      {children}
    </Link>
  );
}

export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="SeatLock home">
      <span className="logo-mark" aria-hidden="true"><Ticket /></span>
      <span>SeatLock</span>
    </Link>
  );
}

// Top bar everywhere (full links on a laptop), and a bottom tab bar on phones.
export default function AppShell({ children }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  const links = linksFor(user);
  // The scanner takes the whole phone screen; it has its own close button.
  const immersive = pathname === '/check-in';
  // Phone tabs: Home, Events, Tickets, Profile, plus Manage OR Scan (five at most).
  const tabs = [
    ...links.filter((l) => !l.organizerHidesOnPhone).slice(0, 3),
    { to: '/profile', text: 'Profile', icon: UserRound, active: (path) => path === '/profile' },
    ...links.slice(3).filter((l) => !l.organizerHidesOnPhone),
  ];

  return (
    <div className={`app ${immersive ? 'immersive' : ''}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <Logo />
          <nav className="topnav" aria-label="Main">
            {links
              .filter((l) => user || l.to !== '/bookings')
              .map(({ to, text, desktopText, icon: Icon, active }) => (
                <NavItem key={to} to={to} current={active(pathname)}>
                  <Icon aria-hidden="true" /> {desktopText ?? text}
                </NavItem>
              ))}
          </nav>
          <div className="topbar-end">
            {!loading && !user && (
              <>
                <Link to={loginLink(pathname, search)} className="btn btn-ghost btn-sm">Log in</Link>
                <Link to="/register" className="btn btn-dark btn-sm">Sign up</Link>
              </>
            )}
            {user && (
              <Link to="/profile" className="topbar-user" aria-label={`Your profile, ${user.name}`}>
                <Avatar name={user.name} size="sm" />
                <span className="name" aria-hidden="true">{user.name}</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1}>{children}</main>

      <nav className="tabbar" aria-label="Main">
        {tabs.map(({ to, text, icon: Icon, active }) => (
          <NavItem key={to} to={to} current={active(pathname)}>
            <Icon aria-hidden="true" />
            {text}
          </NavItem>
        ))}
      </nav>
    </div>
  );
}
