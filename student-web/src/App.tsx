import { useEffect, useState, type FormEvent } from 'react'
import './App.css'

type Student = {
  id: string
  name: string
  email: string
  role: 'student' | 'canteen'
}

type ApiResponse = {
  message?: string
  token?: string
  user?: Student
  errors?: Record<string, string[] | undefined>
}

type MenuCategory = 'tiffins' | 'lunch' | 'puffs-snacks' | 'drinks'
type DietaryType = 'Veg' | 'Egg' | 'Non-Veg'
type DietaryFilter = 'dietary-veg' | 'dietary-egg' | 'dietary-non-veg'
type MenuFilter = 'all' | MenuCategory | DietaryFilter

type MenuItem = {
  id: string
  name: string
  description?: string
  price: number
  stockQuantity: number
  imageUrl?: string
  dietaryType?: DietaryType
  category: MenuCategory
}
type CartQuantities = Record<string, number>
type CheckoutStart = { orderId: string; razorpayOrderId: string; keyId: string; amount: number; currency: 'INR' }
type CheckoutSuccess = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
type CheckoutFailure = { error?: { code?: string; description?: string; reason?: string } }
type PickupSlot = { serviceDate: string; startTime: string; endTime: string }
type PickupConfirmation = { pickupToken: string; pickupOtp?: string; counterNumber?: number; slot: PickupSlot; message?: string }
type RazorpayOptions = {
  key: string; amount: number; currency: string; name: string; description: string; order_id: string;
  handler: (result: CheckoutSuccess) => void; modal: { ondismiss: () => void }
}
type RazorpayInstance = { open: () => void; close: () => void; on: (event: 'payment.failed', handler: (result: CheckoutFailure) => void) => void }
type RazorpayConstructor = new (options: RazorpayOptions) => RazorpayInstance
declare global { interface Window { Razorpay?: RazorpayConstructor } }

function getSavedCart(): CartQuantities {
  try {
    const savedCart: unknown = JSON.parse(sessionStorage.getItem('studentCart') ?? '{}')
    if (typeof savedCart !== 'object' || savedCart === null || Array.isArray(savedCart)) return {}

    return Object.fromEntries(
      Object.entries(savedCart).filter((entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isInteger(entry[1]) && entry[1] > 0,
      ),
    )
  } catch {
    return {}
  }
}

const menuBannerImage = new URL('../../images/image_1.png', import.meta.url).href

const menuCategories: { id: MenuCategory; label: string }[] = [
  { id: 'tiffins', label: 'Tiffins' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'puffs-snacks', label: 'Puffs & Snacks' },
  { id: 'drinks', label: 'Drinks' },
]

const dietaryFilters: { id: DietaryFilter; dietaryType: DietaryType; label: string }[] = [
  { id: 'dietary-veg', dietaryType: 'Veg', label: 'Veg' },
  { id: 'dietary-egg', dietaryType: 'Egg', label: 'Egg' },
  { id: 'dietary-non-veg', dietaryType: 'Non-Veg', label: 'Non-Veg' },
]

const menuFilters: { id: MenuFilter; label: string }[] = [
  { id: 'all', label: 'All Items' },
  ...menuCategories,
  ...dietaryFilters.map(({ id, label }) => ({ id, label })),
]

function App() {
  const [screen, setScreen] = useState<'welcome' | 'choices' | 'login' | 'signup'>('welcome')
  const [message, setMessage] = useState('')
  const [student, setStudent] = useState<Student | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCheckingSession, setIsCheckingSession] = useState(true)
  const [dashboardSection, setDashboardSection] = useState<'home' | 'wallet'>('home')
  const [menuFilter, setMenuFilter] = useState<MenuFilter>('all')
  const [menuItems, setMenuItems] = useState<MenuItem[]>([])
  const [cartQuantities, setCartQuantities] = useState<CartQuantities>(getSavedCart)
  const [selectedMenuItem, setSelectedMenuItem] = useState<MenuItem | null>(null)
  const [isLoadingMenu, setIsLoadingMenu] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const [checkoutMessage, setCheckoutMessage] = useState('')
  const [confirmedSlot, setConfirmedSlot] = useState<PickupSlot | null>(null)
  const [pickupConfirmation, setPickupConfirmation] = useState<PickupConfirmation | null>(null)

  const matchesFilter = (item: MenuItem, filter: MenuFilter) => {
    if (filter === 'all') return true
    const dietaryFilter = dietaryFilters.find((option) => option.id === filter)
    return dietaryFilter ? item.dietaryType === dietaryFilter.dietaryType : item.category === filter
  }

  const visibleMenuItems = menuItems.filter((item) => matchesFilter(item, menuFilter))
  const cartItems = menuItems
    .filter((item) => (cartQuantities[item.id] ?? 0) > 0)
    .map((item) => ({ item, quantity: cartQuantities[item.id] ?? 0 }))
  const cartCount = Object.values(cartQuantities).reduce((total, quantity) => total + quantity, 0)
  const cartSubtotal = cartItems.reduce((total, { item, quantity }) => total + item.price * quantity, 0)

  const menuCount = (filter: MenuFilter) => menuItems.filter((item) => matchesFilter(item, filter)).length

  useEffect(() => {
    try {
      sessionStorage.setItem('studentCart', JSON.stringify(cartQuantities))
    } catch {
      setMenuError('Could not save your tray in this browser session.')
    }
  }, [cartQuantities])

  useEffect(() => {
    if (!selectedMenuItem) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedMenuItem(null)
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selectedMenuItem])

  function changeCartQuantity(itemId: string, change: number) {
    setCartQuantities((current) => {
      const nextQuantity = (current[itemId] ?? 0) + change
      const updated = { ...current }
      if (nextQuantity <= 0) delete updated[itemId]
      else updated[itemId] = nextQuantity
      return updated
    })
  }

  function scrollToTray() {
    document.getElementById('student-tray')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  async function handleCheckout() {
    const token = sessionStorage.getItem('studentToken')
    if (!token || cartItems.length === 0) return

    setIsCheckingOut(true)
    setCheckoutMessage('')
    setConfirmedSlot(null)
    setPickupConfirmation(null)
    try {
      const startResponse = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })) }),
      })
      const startResult = await startResponse.json() as CheckoutStart & { message?: string }
      if (!startResponse.ok) throw new Error(startResult.message || 'Could not start checkout.')

      if (!window.Razorpay) {
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement('script')
          script.src = 'https://checkout.razorpay.com/v1/checkout.js'
          script.onload = () => resolve()
          script.onerror = () => reject(new Error('Could not load Razorpay Checkout.'))
          document.body.appendChild(script)
        })
      }
      if (!window.Razorpay) throw new Error('Razorpay Checkout is unavailable.')

      const checkout = new window.Razorpay({
        key: startResult.keyId,
        amount: startResult.amount,
        currency: startResult.currency,
        name: 'VBIT Campus Canteen',
        description: 'Student canteen order',
        order_id: startResult.razorpayOrderId,
        handler: async (paymentResult) => {
          try {
            const verifyResponse = await fetch(`/api/orders/${startResult.orderId}/verify-payment`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayPaymentId: paymentResult.razorpay_payment_id,
                razorpayOrderId: paymentResult.razorpay_order_id,
                razorpaySignature: paymentResult.razorpay_signature,
              }),
            })
            const verifyResult = await verifyResponse.json() as Partial<PickupConfirmation>
            if (!verifyResponse.ok || !verifyResult.slot) throw new Error(verifyResult.message || 'Payment confirmation is pending.')
            setConfirmedSlot(verifyResult.slot)
            if (verifyResult.pickupToken) {
              setPickupConfirmation({
                pickupToken: verifyResult.pickupToken,
                pickupOtp: verifyResult.pickupOtp,
                counterNumber: verifyResult.counterNumber,
                slot: verifyResult.slot,
                message: verifyResult.message,
              })
            }
            setCartQuantities({})
            setCheckoutMessage(verifyResult.pickupToken
              ? 'Payment confirmed. Show this token and OTP at pickup:'
              : verifyResult.message || 'Payment confirmed. Your pickup window is assigned:')
          } catch (error: unknown) {
            setCheckoutMessage(error instanceof Error ? error.message : 'Could not confirm payment. Please check Wallet & Orders or contact the canteen.')
          } finally {
            setIsCheckingOut(false)
          }
        },
        modal: { ondismiss: () => setIsCheckingOut(false) },
      })
      checkout.on('payment.failed', ({ error }) => {
        const details = [error?.reason, error?.code].filter(Boolean).join(' · ')
        const message = error?.description || 'Payment failed. Please try another payment method.'
        setCheckoutMessage(details ? `${message} (${details})` : message)
        checkout.close()
        setIsCheckingOut(false)
        void fetch(`/api/orders/${startResult.orderId}/cancel`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => undefined)
      })
      checkout.open()
    } catch (error: unknown) {
      setCheckoutMessage(error instanceof Error ? error.message : 'Could not reach checkout. Please try again.')
      setIsCheckingOut(false)
    }
  }

  useEffect(() => {
    async function loadMenu() {
      try {
        const response = await fetch('/api/menu')
        const result = (await response.json()) as { items?: (Omit<MenuItem, 'id'> & { _id: string })[]; message?: string }

        if (!response.ok) {
          throw new Error(result.message || 'Could not load the menu.')
        }

        setMenuItems((result.items ?? []).map(({ _id, ...item }) => ({ ...item, id: _id })))
      } catch (error: unknown) {
        setMenuError(error instanceof Error ? error.message : 'Could not reach the menu server.')
      } finally {
        setIsLoadingMenu(false)
      }
    }

    void loadMenu()
  }, [])

  useEffect(() => {
    const token = sessionStorage.getItem('studentToken')

    if (!token) {
      setIsCheckingSession(false)
      return
    }

    async function restoreSession() {
      try {
        const response = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${token}` },
        })

        if (!response.ok) {
          throw new Error('Your sign-in session has expired. Please sign in again.')
        }

        const result = (await response.json()) as { user: Student }
        setStudent(result.user)
      } catch {
        sessionStorage.removeItem('studentToken')
      } finally {
        setIsCheckingSession(false)
      }
    }

    void restoreSession()
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const isSignup = screen === 'signup'
    const email = String(formData.get('email') ?? '')
    const password = String(formData.get('password') ?? '')
    const requestBody = isSignup
      ? { name: String(formData.get('name') ?? ''), email, password }
      : { email, password }

    setIsSubmitting(true)
    setMessage('')

    try {
      const response = await fetch(`/api/auth/${isSignup ? 'signup' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      })
      const result = (await response.json()) as ApiResponse

      if (!response.ok) {
        const validationMessages = Object.values(result.errors ?? {})
          .flat()
          .filter((error): error is string => Boolean(error))
          .join(' ')
        throw new Error(validationMessages || result.message || 'Could not sign in.')
      }

      if (!result.token || !result.user) {
        throw new Error('The server returned an incomplete sign-in response.')
      }

      sessionStorage.setItem('studentToken', result.token)
      setStudent(result.user)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server. Please try again.')
    } finally {
      setIsSubmitting(false)
    }
  }

  function handleSignOut() {
    sessionStorage.removeItem('studentToken')
    sessionStorage.removeItem('studentCart')
    setCartQuantities({})
    setStudent(null)
    setMessage('')
    setScreen('welcome')
    setDashboardSection('home')
  }

  function showScreen(nextScreen: typeof screen) {
    setScreen(nextScreen)
    setMessage('')
  }

  return (
    <main className="page-shell">
      <header className="site-header">
        <a className="brand" href="/" aria-label="Vignana Bharathi Institute of Technology canteen home">
          <img src="/collegeLogo.png" alt="" className="brand-logo" />
          <span className="brand-copy">
            <strong>Vignana Bharathi Institute of Technology</strong>
            <span>Campus Canteen</span>
          </span>
        </a>
        <span className="campus-label"><span className="status-dot" /> Student portal</span>
      </header>

      {student ? (
      <section className="dashboard" aria-label="Student dashboard">
        <div className="dashboard-topbar">
          <p className="campus-hours">Trupthi Block <span>&bull; Open 7:30 AM &ndash; 6:30 PM</span></p>
          <nav className="dashboard-tabs" aria-label="Dashboard sections">
            <button
              className={dashboardSection === 'home' ? 'dashboard-tab-active' : ''}
              type="button"
              aria-pressed={dashboardSection === 'home'}
              onClick={() => setDashboardSection('home')}
            >Home &amp; Specials</button>
            <button
              className={dashboardSection === 'wallet' ? 'dashboard-tab-active' : ''}
              type="button"
              aria-pressed={dashboardSection === 'wallet'}
              onClick={() => setDashboardSection('wallet')}
            >Wallet &amp; Orders</button>
          </nav>
          <button className="dashboard-signout" type="button" onClick={handleSignOut}>Sign out <span aria-hidden="true">&larr;</span></button>
        </div>

        {dashboardSection === 'home' ? (
        <section className="home-specials" aria-label="Home and canteen menu">
          <div className="menu-hero">
            <div className="menu-hero-copy">
              <p className="dashboard-card-label">VIGNANA BHARATHI OFFICIAL MENU <span className="demo-label">DEMO MENU</span></p>
              <h1 className="menu-title">Fresh Tiffins, Puffs<br />&amp; Lunch Menu</h1>
              <p>Order from the Vignana Bharathi Institute of Technology canteen board. Filter the menu by meal type.</p>
              <div className="menu-hero-meta"><span>40 items</span><span>Pricing update pending</span></div>
              <a className="browse-menu-link" href="#college-menu">Browse Menu <span aria-hidden="true">&darr;</span></a>
            </div>
            <div className="menu-hero-photo">
              <img src={menuBannerImage} alt="South Indian tiffin plate with dosa, wada, chutney, and coffee" />
            </div>
            <div className="next-break-card">
              <span className="break-icon" aria-hidden="true">◷</span>
              <small>NEXT BREAK</small>
              <strong>11:00 AM</strong>
              <span>18 mins</span>
            </div>
          </div>

          <div className="sample-order-banner">
            <span className="sample-order-token">#VB-204</span>
            <div className="sample-order-copy">
              <small>DEMO ACTIVE ORDER</small>
              <strong>Masala Dosa + Coffee</strong>
              <span>Preparing at Tiffins Counter &bull; Estimated pickup in ~3 mins</span>
            </div>
            <span className="order-status">Preparing</span>
          </div>

          <div className="menu-layout" id="college-menu">
            <section className="menu-section" aria-labelledby="menu-heading">
              <div className="menu-heading-row">
                <div>
                  <p className="dashboard-card-label">CAMPUS CANTEEN MENU</p>
                  <h2 id="menu-heading">All {menuItems.length} items</h2>
                  <p className="menu-count">Showing {visibleMenuItems.length} items</p>
                </div>
                <button className="tray-button" type="button" onClick={scrollToTray}>Tray <span>({cartCount})</span></button>
              </div>

              <div className="menu-filters" role="group" aria-label="Filter menu items">
                {menuFilters.map((category) => (
                  <button
                    key={category.id}
                    className={menuFilter === category.id ? 'menu-filter-active' : ''}
                    type="button"
                    aria-pressed={menuFilter === category.id}
                    onClick={() => setMenuFilter(category.id)}
                  >
                    {category.label} <span>({menuCount(category.id)})</span>
                  </button>
                ))}
              </div>

              <div className="menu-items-grid">
                {isLoadingMenu ? (
                  <p role="status">Loading menu...</p>
                ) : menuError ? (
                  <p role="alert">{menuError}</p>
                ) : visibleMenuItems.length === 0 ? (
                  <p role="status">No available items in this category yet.</p>
                ) : visibleMenuItems.map((item, index) => (
                  <article className="menu-item-card" key={item.id}>
                    <button className="menu-item-detail-trigger" type="button" onClick={() => setSelectedMenuItem(item)} aria-label={`View details for ${item.name}`}>
                      <div className={`menu-item-art menu-art-${index % 4}`} aria-hidden="true">
                        {item.imageUrl ? <img src={item.imageUrl} alt="" loading="lazy" /> : item.name.slice(0, 1)}
                      </div>
                      <div className="menu-item-details">
                        <div className="menu-item-meta">{item.dietaryType && <span className={`dietary-label dietary-${item.dietaryType.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{item.dietaryType}</span>}<span>{menuCategories.find((category) => category.id === item.category)?.label}</span></div>
                        <h3>{item.name}</h3>
                        {item.description && <p className="menu-item-description">{item.description}</p>}
                      </div>
                    </button>
                    <div className="menu-item-footer"><strong>₹{item.price}</strong><button type="button" disabled={item.stockQuantity <= 0} onClick={() => changeCartQuantity(item.id, 1)}>{item.stockQuantity <= 0 ? 'Sold out' : cartQuantities[item.id] ? 'Add another' : 'Add to Tray'}</button></div>
                  </article>
                ))}
              </div>
            </section>

            <aside className="tray-card" id="student-tray" aria-labelledby="tray-heading">
              <div className="tray-heading-row"><h2 id="tray-heading">Your Pre-Order Tray</h2><span>{cartCount} {cartCount === 1 ? 'item' : 'items'}</span></div>
              {cartCount === 0 ? (
                <div className="tray-empty"><span className="tray-empty-icon" aria-hidden="true">▱</span><p>Your tray is empty.</p><small>Add menu items to build your order.</small></div>
              ) : (
                <div className="tray-items">
                  {cartItems.map(({ item, quantity }) => (
                    <div className="tray-item" key={item.id}>
                      <div className="tray-item-copy"><strong>{item.name}</strong><small>₹{(item.price * quantity).toFixed(2)}</small></div>
                      <div className="quantity-controls" aria-label={`${item.name} quantity`}>
                        <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeCartQuantity(item.id, -1)}>−</button>
                        <span>{quantity}</span>
                        <button type="button" aria-label={`Add one ${item.name}`} onClick={() => changeCartQuantity(item.id, 1)}>+</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <div className="tray-total"><span>Subtotal</span><strong>₹{cartSubtotal.toFixed(2)}</strong></div>
              <p className="tray-next-step">Your pickup time will be assigned after payment verification.</p>
              {checkoutMessage && <p className="form-message" role="status">{checkoutMessage}{pickupConfirmation && <strong className="confirmed-pickup">Token: {pickupConfirmation.pickupToken}{pickupConfirmation.pickupOtp && ` · OTP: ${pickupConfirmation.pickupOtp}`}{pickupConfirmation.counterNumber && ` · Counter ${pickupConfirmation.counterNumber}`}</strong>}{confirmedSlot && <strong className="confirmed-pickup">Pickup: {confirmedSlot.serviceDate} · {confirmedSlot.startTime}–{confirmedSlot.endTime}</strong>}</p>}
              <button className="primary-button tray-pay-button" type="button" disabled={cartCount === 0 || isCheckingOut} onClick={() => void handleCheckout()}>{isCheckingOut ? 'Opening secure checkout…' : 'Continue to payment'}</button>
            </aside>
          </div>

          {selectedMenuItem && (
            <div className="menu-modal-backdrop" role="presentation" onMouseDown={() => setSelectedMenuItem(null)}>
              <section className="menu-detail-modal" role="dialog" aria-modal="true" aria-labelledby="menu-detail-title" onMouseDown={(event) => event.stopPropagation()}>
                <button className="menu-modal-close" type="button" onClick={() => setSelectedMenuItem(null)} aria-label="Close item details">×</button>
                <div className="menu-detail-image">
                  {selectedMenuItem.imageUrl ? <img src={selectedMenuItem.imageUrl} alt={selectedMenuItem.name} /> : <span aria-hidden="true">{selectedMenuItem.name.slice(0, 1)}</span>}
                </div>
                <div className="menu-detail-content">
                  <div className="menu-detail-meta"><span>{menuCategories.find((category) => category.id === selectedMenuItem.category)?.label}</span>{selectedMenuItem.dietaryType && <span className={`dietary-label dietary-${selectedMenuItem.dietaryType.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{selectedMenuItem.dietaryType}</span>}</div>
                  <h2 id="menu-detail-title">{selectedMenuItem.name}</h2>
                  <p className="menu-detail-description">{selectedMenuItem.description || 'No description available for this item.'}</p>
                  <div className="menu-detail-action"><strong>₹{selectedMenuItem.price}</strong><button className="primary-button" type="button" disabled={selectedMenuItem.stockQuantity <= 0} onClick={() => { changeCartQuantity(selectedMenuItem.id, 1); setSelectedMenuItem(null) }}>{selectedMenuItem.stockQuantity <= 0 ? 'Sold out' : 'Add to Tray'}</button></div>
                </div>
              </section>
            </div>
          )}

          <footer className="dashboard-footer"><span>Vignana Bharathi College Canteen &bull; Trupthi Block Ground Floor</span><span>Pre-order cutoff 15 mins before break &bull; Support Desk Ext. 402</span></footer>
        </section>
        ) : (
        <>
        <div className="dashboard-heading">
          <div>
            <p className="card-kicker">YOUR CAMPUS MEAL WALLET <span className="demo-label">DEMO DATA</span></p>
            <h1 className="dashboard-title">{student.name}'s<br /><span>Meal Wallet</span></h1>
            <p className="dashboard-description">Your campus canteen, ready when you are.</p>
          </div>
        </div>

        <p className="demo-note">Wallet, pickup, and order figures below are sample data for this demo.</p>

        <div className="wallet-grid">
          <section className="wallet-card pickup-card" aria-labelledby="pickup-heading">
            <div className="wallet-card-heading">
              <div>
                <p className="dashboard-card-label">ACTIVE PICKUP TOKEN</p>
                <h2 id="pickup-heading">#VB-204</h2>
              </div>
              <span className="order-status">Preparing</span>
            </div>
            <p className="pickup-time">About 3 mins <span>&bull; Counter 1</span></p>
            <p className="pickup-order">Ghee Masala Dosa + Filter Coffee</p>
          </section>

          <section className="wallet-card spend-card" aria-labelledby="spend-heading">
            <p className="dashboard-card-label">DECEMBER SPEND</p>
            <div className="spend-total"><h2 id="spend-heading">&#8377;985.00</h2><span>14 orders</span></div>
            <p className="spend-note">Daily limit: &#8377;300.00 <span>&bull; Saved &#8377;120 on combos</span></p>
          </section>
        </div>

        <section className="dashboard-section" aria-labelledby="reorder-heading">
          <div className="section-heading">
            <div><p className="dashboard-card-label">YOUR FAVOURITES</p><h2 id="reorder-heading">Quick Reorder</h2></div>
            <span className="section-note">Demo items</span>
          </div>
          <div className="reorder-grid">
            <article className="reorder-card">
              <div className="food-art roll-art" aria-hidden="true">R</div>
              <div className="reorder-copy"><h3>Paneer Roll + Chai</h3><p>Counter 3 &bull; ~2 mins</p><strong>&#8377;85</strong></div>
            </article>
            <article className="reorder-card">
              <div className="food-art biryani-art" aria-hidden="true">B</div>
              <div className="reorder-copy"><h3>Veg Dum Biryani</h3><p>Counter 2 &bull; ~6 mins</p><strong>&#8377;85</strong></div>
            </article>
            <article className="reorder-card">
              <div className="food-art coffee-art" aria-hidden="true">C</div>
              <div className="reorder-copy"><h3>Campus Cold Coffee</h3><p>Counter 3 &bull; ~2 mins</p><strong>&#8377;45</strong></div>
            </article>
          </div>
        </section>

        <section className="dashboard-section activity-section" aria-labelledby="activity-heading">
          <div className="section-heading">
            <div><p className="dashboard-card-label">WALLET HISTORY</p><h2 id="activity-heading">Recent Orders &amp; Wallet Activity</h2></div>
            <span className="section-note">Showing last 5 sample entries</span>
          </div>
          <div className="activity-table-wrap">
            <table className="activity-table">
              <thead><tr><th>Token / Ref</th><th>Order details</th><th>Counter</th><th>Date &amp; time</th><th>Amount</th></tr></thead>
              <tbody>
                <tr><td>#VB-204</td><td>Ghee Masala Dosa, Filter Coffee</td><td>Counter 1</td><td>Today, 10:42 AM</td><td>&minus;&#8377;80.00</td></tr>
                <tr><td>#VB-176</td><td>Paneer Tikka Kathi Roll, Masala Chai</td><td>Counter 3</td><td>Yesterday, 1:15 PM</td><td>&minus;&#8377;85.00</td></tr>
                <tr><td>UPI-8821</td><td>Meal Wallet Top-Up (GPay)</td><td>Online</td><td>Dec 16, 9:05 AM</td><td className="credit-amount">+&#8377;500.00</td></tr>
                <tr><td>#VB-142</td><td>Hyderabadi Veg Dum Biryani</td><td>Counter 2</td><td>Dec 15, 12:50 PM</td><td>&minus;&#8377;85.00</td></tr>
                <tr><td>#VB-119</td><td>Punjabi Chole Bhature, Cold Coffee</td><td>Counter 2</td><td>Dec 14, 1:08 PM</td><td>&minus;&#8377;115.00</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <footer className="dashboard-footer"><span>Vignana Bharathi College Canteen &bull; Trupthi Block Ground Floor</span><span>Pre-order cutoff 15 mins before break &bull; Support Desk Ext. 402</span></footer>
        </>
        )}
      </section>
      ) : (
      <section className="main-content" aria-label="Student canteen portal">
        <div className="welcome-panel">
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR CAMPUS, SERVED FRESH</div>
          <h1>Good food.<br /><span>Skip the Queue</span></h1>
          <p className="welcome-copy">
            Skip the queue and enjoy your break. Order from the campus canteen and pick it up when it suits you.
          </p>

          <div className="benefit-list">
            <div className="benefit"><span className="benefit-icon" aria-hidden="true">↗</span><span><strong>Order ahead</strong><small>Choose from today’s canteen menu</small></span></div>
            <div className="benefit"><span className="benefit-icon clock-icon" aria-hidden="true">◷</span><span><strong>Pick your time</strong><small>Collect during a convenient pickup slot</small></span></div>
          </div>

          <div className="meal-art" aria-hidden="true">
            <span className="art-spark spark-one">✦</span><span className="art-spark spark-two">✦</span>
            <div className="steam steam-one" /><div className="steam steam-two" />
            <div className="bowl"><span className="bowl-food">●　●<br />　●　●</span></div>
            <div className="bowl-base" />
          </div>
          <p className="footer-note">Made for the moments between classes.</p>
        </div>

        <div className="access-panel">
          <div className="access-card">
            {isCheckingSession ? (
              <p className="session-message" role="status">Checking your sign-in...</p>
            ) : screen === 'login' ? (
              <>
                <p className="card-kicker">WELCOME BACK</p>
                <h2>Student sign in</h2>
                <p className="card-intro">Use your college account to continue.</p>
                <form className="login-form" onSubmit={handleSubmit}>
                  <label htmlFor="login-email">College email</label>
                  <input id="login-email" name="email" type="email" autoComplete="email" placeholder="e.g. 24p61a6752@vbithyd.ac.in" required />
                  <label htmlFor="login-password">Password</label>
                  <input id="login-password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
                  <button className="primary-button form-button" type="submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Signing in...' : 'Sign in'} <span aria-hidden="true">&rarr;</span>
                  </button>
                  {message && <p className="form-message" role="status">{message}</p>}
                </form>
                <p className="account-prompt">New student? <button className="text-button" type="button" onClick={() => showScreen('signup')}>Create an account</button></p>
                <button className="text-button back-button" type="button" onClick={() => showScreen('choices')}>&larr; Back to choices</button>
              </>
            ) : screen === 'signup' ? (
              <>
                <p className="card-kicker">JOIN THE CAMPUS CANTEEN</p>
                <h2>Create your student account</h2>
                <p className="card-intro">Use your college details to get started.</p>
                <form className="login-form" onSubmit={handleSubmit}>
                  <label htmlFor="student-name">Full name</label>
                  <input id="student-name" name="name" type="text" autoComplete="name" placeholder="Enter your full name" required />
                  <label htmlFor="signup-email">College email</label>
                  <input id="signup-email" name="email" type="email" autoComplete="email" placeholder="e.g. 24p61a6752@vbithyd.ac.in" required />
                  <label htmlFor="signup-password">Password</label>
                  <input id="signup-password" name="password" type="password" autoComplete="new-password" placeholder="Create password" minLength={8} aria-describedby="signup-password-hint" required />
                  <small className="field-hint" id="signup-password-hint">At least 8 characters</small>
                  <button className="primary-button form-button" type="submit" disabled={isSubmitting}>
                    {isSubmitting ? 'Creating account...' : 'Create account'} <span aria-hidden="true">&rarr;</span>
                  </button>
                  {message && <p className="form-message" role="status">{message}</p>}
                </form>
                <p className="account-prompt">Already registered? <button className="text-button" type="button" onClick={() => showScreen('login')}>Sign in</button></p>
                <button className="text-button back-button" type="button" onClick={() => showScreen('choices')}>&larr; Back to choices</button>
              </>
            ) : screen === 'choices' ? (
              <>
                <p className="card-kicker">GET STARTED</p>
                <h2>Welcome to<br />your VBIT Canteen.</h2>
                <p className="card-intro">Choose an option to continue with your student account.</p>
                <div className="choice-buttons">
                  <button className="primary-button" type="button" onClick={() => showScreen('signup')}>Create a student account <span aria-hidden="true">&rarr;</span></button>
                  <button className="secondary-button" type="button" onClick={() => showScreen('login')}>
                    <span className="secondary-icon" aria-hidden="true">↪</span>
                    <span>I already have an account</span>
                    <span className="secondary-arrow" aria-hidden="true">→</span>
                  </button>
                </div>
                <button className="text-button back-button" type="button" onClick={() => showScreen('welcome')}>&larr; Back to welcome</button>
              </>
            ) : (
              <>
                <h2>Welcome to<br />your VBIT Canteen.</h2>
                <p className="card-intro">Sign in to explore the menu, place an order, and plan your pickup.</p>
                <button className="primary-button" type="button" onClick={() => showScreen('choices')}>Get started <span aria-hidden="true">&rarr;</span></button>
                <div className="card-divider"><span /> <small>QUICK &amp; EASY</small> <span /></div>
                <div className="quick-facts">
                  <div><span className="fact-icon" aria-hidden="true">01</span><p><strong>Browse</strong><small>See what’s cooking</small></p></div>
                  <div><span className="fact-icon" aria-hidden="true">02</span><p><strong>Pick up</strong><small>On your schedule</small></p></div>
                </div>
              </>
            )}
          </div>
          <p className="help-note">Need help signing in? <a href="mailto:canteen@vbiet.edu.in">Contact the canteen</a></p>
        </div>
      </section>
      )}
    </main>
  )
}

export default App
