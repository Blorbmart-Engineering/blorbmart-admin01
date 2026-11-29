import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import { SessionProvider, useSession } from './contexts/SessionContext'
import Shell from './components/Shell'
import CampusShell from './components/CampusShell'
import { Skeleton } from './components/ui'
import { BrandMarkDraw } from './components/Brand'
import Login from './pages/Login'

/*
 * Routes are split so the sign-in screen does not download the console.
 *
 * That matters more than it looks: this app is mostly opened by people who are
 * already signed in, but the one path that must never be slow is the one taken
 * by somebody trying to get in during an incident.
 */
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Health = lazy(() => import('./pages/Health'))
const ActivityLog = lazy(() => import('./pages/ActivityLog'))
const Orders = lazy(() => import('./pages/Orders'))
const Products = lazy(() => import('./pages/Products'))
const RestaurantMenus = lazy(() => import('./pages/RestaurantMenus'))
const StockPhotos = lazy(() => import('./pages/StockPhotos'))
const WorkCompanies = lazy(() => import('./pages/WorkCompanies'))
const Vendors = lazy(() => import('./pages/Vendors'))
const Campuses = lazy(() => import('./pages/Campuses'))
const AdminMarket = lazy(() => import('./pages/AdminMarket'))
const AdminMarketplace = lazy(() => import('./pages/AdminMarketplace'))
const AdminMarketRuns = lazy(() => import('./pages/AdminMarketRuns'))
const Users = lazy(() => import('./pages/Users'))
const Riders = lazy(() => import('./pages/Riders'))
const Safety = lazy(() => import('./pages/Safety'))
const Deliveries = lazy(() => import('./pages/Deliveries'))
const Wallets = lazy(() => import('./pages/Wallets'))
const Statements = lazy(() => import('./pages/Statements'))
const FundingAlerts = lazy(() => import('./pages/FundingAlerts'))
const CustomerWallets = lazy(() => import('./pages/CustomerWallets'))
const ManualWalletCredits = lazy(() => import('./pages/ManualWalletCredits'))
const Ratings = lazy(() => import('./pages/Ratings'))
const VendorReadiness = lazy(() => import('./pages/VendorReadiness'))
const MarketingLibrary = lazy(() => import('./pages/MarketingLibrary'))
const Bills = lazy(() => import('./pages/Bills'))
const Promos = lazy(() => import('./pages/Promos'))
const StoreDiscounts = lazy(() => import('./pages/StoreDiscounts'))
const StoreLocations = lazy(() => import('./pages/StoreLocations'))
const Landmarks = lazy(() => import('./pages/Landmarks'))
const Carousel = lazy(() => import('./pages/Carousel'))
const Events = lazy(() => import('./pages/Events'))
const Broadcast = lazy(() => import('./pages/Broadcast'))
const Announcements = lazy(() => import('./pages/Announcements'))
const Seasons = lazy(() => import('./pages/Seasons'))
const Careers = lazy(() => import('./pages/Careers'))
const Volunteers = lazy(() => import('./pages/Volunteers'))
const GiftCards = lazy(() => import('./pages/GiftCards'))
const Commissions = lazy(() => import('./pages/Commissions'))
const Profit = lazy(() => import('./pages/Profit'))
const Settings = lazy(() => import('./pages/Settings'))

/* The campus console. A head of operations never loads any of the above. */
const SetPassword = lazy(() => import('./pages/campus/SetPassword'))
const CampusDashboard = lazy(() => import('./pages/campus/CampusDashboard'))
const CampusOrders = lazy(() => import('./pages/campus/CampusOrders'))
const CampusMarket = lazy(() => import('./pages/campus/CampusMarket'))
const CampusMarketplace = lazy(() => import('./pages/campus/CampusMarketplace'))
const CampusMarketRuns = lazy(() => import('./pages/campus/CampusMarketRuns'))
const CampusVendors = lazy(() => import('./pages/campus/CampusVendors'))
const CampusRiders = lazy(() => import('./pages/campus/CampusRiders'))
const CampusSafety = lazy(() => import('./pages/campus/CampusSafety'))
const CampusBroadcast = lazy(() => import('./pages/campus/CampusBroadcast'))

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      // An operations console should reflect reality when you look back at it,
      // rather than showing whatever was true when the tab was last focused.
      refetchOnWindowFocus: true,
    },
  },
})

function PageSkeleton() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-7 w-48" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  )
}

/**
 * The mark writing itself on the console's ground. The guards hold it only
 * until the mark is written — about a second — so a fast session check never
 * cuts it off mid-stroke.
 */
function Splash() {
  return (
    <div className="grid min-h-screen place-items-center bg-void">
      <BrandMarkDraw className="h-14 w-[54px] text-brand" />
    </div>
  )
}

/**
 * Everything behind the admin console requires an admin the *server*
 * recognises.
 *
 * A head of operations who lands on an admin URL is redirected to their own
 * console rather than shown the "not an admin" wall — they are signed in
 * correctly and there is somewhere for them to be, which is not the case for
 * the buyer that wall was written for.
 */
function Guarded({ children }: { children: ReactNode }) {
  const { user, identity, role, loading } = useSession()

  if (loading) return <Splash />
  if (role === 'head_of_ops') return <Navigate to="/campus" replace />
  if (!user || role !== 'admin' || !identity?.admin) return <Login />

  return (
    <Shell>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </Shell>
  )
}

/**
 * The campus console.
 *
 * `mustChangePassword` is checked here rather than inside a route, so there is
 * no campus URL that reaches past it. Somebody arriving from the credentials
 * email is holding a password that was generated for them and has been sitting
 * in an inbox; replacing it is the first thing that happens, not a task they
 * can navigate around.
 */
function CampusGuarded({ children }: { children: ReactNode }) {
  const { user, campus, role, loading } = useSession()

  if (loading) return <Splash />
  if (role === 'admin') return <Navigate to="/" replace />
  if (!user || role !== 'head_of_ops') return <Login />

  if (campus?.mustChangePassword) {
    return (
      <Suspense fallback={<Splash />}>
        <SetPassword />
      </Suspense>
    )
  }

  return (
    <CampusShell>
      <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
    </CampusShell>
  )
}

/**
 * Sends each role to the console it belongs in.
 *
 * The credentials email links to `/campus`, so a head of operations lands
 * there directly. This exists for the person who bookmarks `/` or types the
 * bare domain, and for an admin who follows a campus link out of habit.
 */
function RoleHome() {
  const { role, loading } = useSession()
  if (loading) return <Splash />
  if (role === 'head_of_ops') return <Navigate to="/campus" replace />
  return <Navigate to="/" replace />
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <BrowserRouter>
          <Routes>
            {(
              [
                ['/', <Dashboard key="d" />],
                ['/health', <Health key="h" />],
                ['/activity', <ActivityLog key="a" />],
                ['/orders', <Orders key="o" />],
                ['/products', <Products key="p" />],
                ['/restaurant-menus', <RestaurantMenus key="rm" />],
                ['/stock-photos', <StockPhotos key="sp" />],
                ['/work-companies', <WorkCompanies key="wc" />],
                ['/vendors', <Vendors key="v" />],
                ['/campuses', <Campuses key="c" />],
                ['/campuses/:campusId/market', <AdminMarket key="cmk" />],
                ['/campuses/:campusId/marketplace', <AdminMarketplace key="cmp" />],
                ['/campuses/:campusId/market-runs', <AdminMarketRuns key="cmr" />],
                ['/events', <Events key="ev" />],
                ['/users', <Users key="u" />],
                ['/riders', <Riders key="r" />],
                ['/safety', <Safety key="sf" />],
                ['/deliveries', <Deliveries key="dl" />],
                ['/careers', <Careers key="cj" />],
                ['/volunteers', <Volunteers key="vl" />],
                ['/wallets', <Wallets key="w" />],
                ['/statements', <Statements key="st" />],
                ['/funding-alerts', <FundingAlerts key="fa" />],
                ['/customer-wallets', <CustomerWallets key="cw" />],
                ['/manual-wallet-credits', <ManualWalletCredits key="mwc" />],
                ['/ratings', <Ratings key="rt" />],
                ['/vendor-readiness', <VendorReadiness key="vr" />],
                ['/marketing', <MarketingLibrary key="mk" />],
                ['/bills', <Bills key="b" />],
                ['/gift-cards', <GiftCards key="gc" />],
                ['/promos', <Promos key="pr" />],
                ['/store-discounts', <StoreDiscounts key="sd" />],
                ['/store-locations', <StoreLocations key="sl" />],
                ['/landmarks', <Landmarks key="l" />],
                ['/carousel', <Carousel key="ca" />],
                ['/broadcast', <Broadcast key="br" />],
                ['/popups', <Announcements key="pu" />],
                ['/seasons', <Seasons key="se" />],
                ['/commissions', <Commissions key="cm" />],
                ['/profit', <Profit key="pf" />],
                ['/settings', <Settings key="s" />],
              ] as const
            ).map(([path, element]) => (
              <Route key={path} path={path} element={<Guarded>{element}</Guarded>} />
            ))}

            {(
              [
                ['/campus', <CampusDashboard key="cd" />],
                ['/campus/orders', <CampusOrders key="co" />],
                ['/campus/market', <CampusMarket key="cm" />],
                ['/campus/marketplace', <CampusMarketplace key="cmp" />],
                ['/campus/market-runs', <CampusMarketRuns key="cmr" />],
                ['/campus/vendors', <CampusVendors key="cv" />],
                ['/campus/riders', <CampusRiders key="cr" />],
                ['/campus/safety', <CampusSafety key="cs" />],
                ['/campus/broadcast', <CampusBroadcast key="cb" />],
              ] as const
            ).map(([path, element]) => (
              <Route key={path} path={path} element={<CampusGuarded>{element}</CampusGuarded>} />
            ))}

            <Route path="*" element={<RoleHome />} />
          </Routes>
        </BrowserRouter>

        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3600,
            style: {
              background: '#1a2130',
              color: '#eef2f8',
              border: '1px solid #232c3d',
              borderRadius: '10px',
              fontSize: '13.5px',
              fontWeight: 600,
            },
            success: { iconTheme: { primary: '#22c55e', secondary: '#0a0d12' } },
            error: { iconTheme: { primary: '#f43f5e', secondary: '#0a0d12' } },
          }}
        />
      </SessionProvider>
    </QueryClientProvider>
  )
}
