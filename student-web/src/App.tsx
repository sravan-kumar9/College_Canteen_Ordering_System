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
type AvailablePickupSlot = PickupSlot & { _id: string }
type PickupWindowChoice = 'lunch' | 'snacks'
type PickupConfirmation = { orderId: string; pickupToken: string; pickupOtp?: string; counterNumber?: number; slot: PickupSlot; message?: string }
type StudentOrder = {
  _id: string
  items: { name: string; unitPricePaisa: number; quantity: number }[]
  totalAmountPaisa: number
  status: 'Pending' | 'Paid' | 'Preparing' | 'Ready' | 'Collected'
  paymentStatus: 'pending' | 'captured' | 'failed' | 'cancelled'
  pickupTokenNumber?: number
  pickupTokenDate?: string
  pickupCounterNumber?: number
  pickupOtpUsedAt?: string
  createdAt: string
  slotId?: PickupSlot | null
}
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

function getSavedPickupOtps(): Record<string, string> {
  try {
    const savedOtps: unknown = JSON.parse(sessionStorage.getItem('studentPickupOtps') ?? '{}')
    if (typeof savedOtps !== 'object' || savedOtps === null || Array.isArray(savedOtps)) return {}
    return Object.fromEntries(Object.entries(savedOtps).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
  } catch {
    return {}
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

async function fetchStudentOrders(token: string): Promise<StudentOrder[]> {
  const response = await fetch(apiUrl('/api/orders/mine'), { headers: { Authorization: `Bearer ${token}` } })
  const result = await response.json() as { orders?: StudentOrder[]; message?: string }
  if (!response.ok) throw new Error(result.message || 'Could not load your orders.')
  return result.orders ?? []
}

async function reconcileCapturedOrder(token: string, orderId: string): Promise<PickupConfirmation | null> {
  const response = await fetch(apiUrl(`/api/orders/${orderId}/reconcile-payment`), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await response.json() as Partial<PickupConfirmation> & { message?: string }
  if (!response.ok) return null
  if (!result.pickupToken || !result.slot) return null
  return { orderId, pickupToken: result.pickupToken, pickupOtp: result.pickupOtp, counterNumber: result.counterNumber, slot: result.slot, message: result.message }
}

async function fetchAvailablePickupSlots(): Promise<AvailablePickupSlot[]> {
  const response = await fetch(apiUrl('/api/slots'))
  const result = await response.json() as { slots?: AvailablePickupSlot[]; message?: string }
  if (!response.ok) throw new Error(result.message || 'Could not load pickup times.')
  return result.slots ?? []
}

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
  const [cartNotice, setCartNotice] = useState('')
  const [recentlyAddedItemId, setRecentlyAddedItemId] = useState<string | null>(null)
  const [isLoadingMenu, setIsLoadingMenu] = useState(true)
  const [menuError, setMenuError] = useState('')
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const [checkoutMessage, setCheckoutMessage] = useState('')
  const [confirmedSlot, setConfirmedSlot] = useState<PickupSlot | null>(null)
  const [pickupConfirmation, setPickupConfirmation] = useState<PickupConfirmation | null>(null)
  const [pickupOtps, setPickupOtps] = useState<Record<string, string>>(getSavedPickupOtps)
  const [isPaymentSuccessOpen, setIsPaymentSuccessOpen] = useState(false)
  const [isOrderPolicyOpen, setIsOrderPolicyOpen] = useState(false)
  const [isCartOpen, setIsCartOpen] = useState(false)
  const [studentOrders, setStudentOrders] = useState<StudentOrder[]>([])
  const [selectedStudentOrder, setSelectedStudentOrder] = useState<StudentOrder | null>(null)
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [availablePickupSlots, setAvailablePickupSlots] = useState<AvailablePickupSlot[]>([])
  const [selectedPickupWindow, setSelectedPickupWindow] = useState<PickupWindowChoice>('lunch')
  const [isLoadingPickupSlots, setIsLoadingPickupSlots] = useState(false)
  const [pickupSlotsError, setPickupSlotsError] = useState('')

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
  const activeStudentOrders = studentOrders.filter((order) => order.status !== 'Collected')
  const collectedStudentOrders = studentOrders.filter((order) => order.status === 'Collected')

  const menuCount = (filter: MenuFilter) => menuItems.filter((item) => matchesFilter(item, filter)).length

  useEffect(() => {
    try {
      sessionStorage.setItem('studentCart', JSON.stringify(cartQuantities))
    } catch {
      setMenuError('Could not save your cart in this browser session.')
    }
  }, [cartQuantities])

  useEffect(() => {
    try {
      sessionStorage.setItem('studentPickupOtps', JSON.stringify(pickupOtps))
    } catch {
      setOrdersError('Could not save pickup OTPs in this browser session.')
    }
  }, [pickupOtps])

  useEffect(() => {
    if (!selectedMenuItem) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedMenuItem(null)
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [selectedMenuItem])

  useEffect(() => {
    if (!isPaymentSuccessOpen) return

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsPaymentSuccessOpen(false)
    }

    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isPaymentSuccessOpen])

  useEffect(() => {
    if (!isOrderPolicyOpen) return
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsOrderPolicyOpen(false)
    }
    document.addEventListener('keydown', closeOnEscape)
    return () => document.removeEventListener('keydown', closeOnEscape)
  }, [isOrderPolicyOpen])

  useEffect(() => {
    if (!selectedStudentOrder) return

    function closeOrderDetails(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelectedStudentOrder(null)
    }

    document.addEventListener('keydown', closeOrderDetails)
    return () => document.removeEventListener('keydown', closeOrderDetails)
  }, [selectedStudentOrder])

  useEffect(() => {
    if (!isCartOpen) return

    function closeCart(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsCartOpen(false)
    }

    document.addEventListener('keydown', closeCart)
    return () => document.removeEventListener('keydown', closeCart)
  }, [isCartOpen])

  useEffect(() => {
    if (!student) return
    const token = sessionStorage.getItem('studentToken')
    if (!token) return

    let isCurrent = true
    setIsLoadingOrders(true)
    setOrdersError('')
    const refreshOrders = async () => {
      try {
        let orders = await fetchStudentOrders(token)
        const capturedPendingOrders = orders.filter((order) => order.status === 'Pending' && order.paymentStatus === 'captured')
        const recovered = await Promise.all(capturedPendingOrders.map((order) => reconcileCapturedOrder(token, order._id)))
        recovered.forEach((confirmation) => {
          if (confirmation?.pickupOtp) setPickupOtps((current) => ({ ...current, [confirmation.orderId]: confirmation.pickupOtp as string }))
        })
        if (capturedPendingOrders.length > 0 && recovered.some(Boolean)) orders = await fetchStudentOrders(token)
        if (isCurrent) setStudentOrders(orders)
      } catch (error: unknown) {
        if (isCurrent) setOrdersError(error instanceof Error ? error.message : 'Could not load your orders.')
      } finally {
        if (isCurrent) setIsLoadingOrders(false)
      }
    }
    refreshOrders()
    const refreshTimer = window.setInterval(refreshOrders, 10000)

    return () => { isCurrent = false; window.clearInterval(refreshTimer) }
  }, [student])

  useEffect(() => {
    if (!student) return
    let isCurrent = true
    setIsLoadingPickupSlots(true)
    setPickupSlotsError('')
    void fetchAvailablePickupSlots()
      .then((slots) => {
        if (!isCurrent) return
        setAvailablePickupSlots(slots)
        const hasLunch = slots.some((slot) => slot.startTime >= '12:20' && slot.endTime <= '14:00')
        setSelectedPickupWindow((current) => current === 'lunch' && !hasLunch ? 'snacks' : current)
      })
      .catch((error: unknown) => { if (isCurrent) setPickupSlotsError(error instanceof Error ? error.message : 'Could not load pickup times.') })
      .finally(() => { if (isCurrent) setIsLoadingPickupSlots(false) })
    return () => { isCurrent = false }
  }, [student])

  function changeCartQuantity(itemId: string, change: number): boolean {
    setCheckoutMessage('')
    const item = menuItems.find((menuItem) => menuItem.id === itemId)
    const currentQuantity = cartQuantities[itemId] ?? 0
    if (change > 0 && item && currentQuantity >= item.stockQuantity) {
      setCartNotice(`${item.name}: only ${item.stockQuantity} available.`)
      window.setTimeout(() => setCartNotice(''), 2600)
      return false
    }
    setCartQuantities((current) => {
      const nextQuantity = (current[itemId] ?? 0) + change
      const updated = { ...current }
      if (nextQuantity <= 0) delete updated[itemId]
      else updated[itemId] = nextQuantity
      return updated
    })
    if (change > 0 && item) {
      setRecentlyAddedItemId(itemId)
      window.setTimeout(() => setRecentlyAddedItemId(null), 650)
      setCartNotice(`${item.name} added to cart.`)
      window.setTimeout(() => setCartNotice(''), 1800)
    }
    return true
  }

  function openCart() {
    if (window.matchMedia('(max-width: 700px)').matches) {
      setIsCartOpen(true)
      return
    }
    document.getElementById('student-cart')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  function renderCartContent(headingId: string, showCloseButton = false) {
    return (
      <>
        <div className="tray-heading-row">
          <h2 id={headingId}>Your Cart</h2>
          <div className="tray-heading-actions">
            <span>{cartCount} {cartCount === 1 ? 'item' : 'items'}</span>
            {showCloseButton && (
              <button className="mobile-cart-close" type="button" onClick={() => setIsCartOpen(false)} aria-label="Close cart">×</button>
            )}
          </div>
        </div>
        <div className="tray-scroll-area">
          {cartCount === 0 ? (
            <div className="tray-empty"><span className="tray-empty-icon" aria-hidden="true">▱</span><p>Your cart is empty.</p><small>Add menu items to start an order.</small></div>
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
        </div>
        <div className="tray-footer">
          <div className="tray-total"><span>Subtotal</span><strong>₹{cartSubtotal.toFixed(2)}</strong></div>
          <p className="tray-next-step">{cartCount === 0 ? 'Your cart is ready for your next order.' : 'Choose lunch or snacks before placing your order.'}</p>
          {cartCount > 0 && <div className="pickup-slot-picker">
            <label htmlFor={`${headingId}-pickup-slot`}>Pickup window</label>
            {isLoadingPickupSlots ? <p role="status">Loading available times…</p> : pickupSlotsError ? <p className="pickup-slot-error" role="alert">{pickupSlotsError}</p> : <select id={`${headingId}-pickup-slot`} value={selectedPickupWindow} onChange={(event) => setSelectedPickupWindow(event.target.value as PickupWindowChoice)}>
              <option value="lunch" disabled={!availablePickupSlots.some((slot) => slot.startTime >= '12:20' && slot.endTime <= '14:00')}>Lunch · 12:20 PM–2:00 PM{availablePickupSlots.some((slot) => slot.startTime >= '12:20' && slot.endTime <= '14:00') ? '' : ' · Unavailable'}</option>
              <option value="snacks" disabled={!availablePickupSlots.some((slot) => slot.startTime >= '15:20' && slot.endTime <= '16:30')}>Snacks · 3:20 PM–4:30 PM{availablePickupSlots.some((slot) => slot.startTime >= '15:20' && slot.endTime <= '16:30') ? '' : ' · Unavailable'}</option>
            </select>}
          </div>}
          {checkoutMessage && <p className="form-message" role="status">{checkoutMessage}{pickupConfirmation && <strong className="confirmed-pickup">Token: {pickupConfirmation.pickupToken}{pickupConfirmation.pickupOtp && ` · OTP: ${pickupConfirmation.pickupOtp}`}{pickupConfirmation.counterNumber && ` · Counter ${pickupConfirmation.counterNumber}`}</strong>}{confirmedSlot && <strong className="confirmed-pickup">Pickup: {confirmedSlot.serviceDate} · {confirmedSlot.startTime}–{confirmedSlot.endTime}</strong>}</p>}
          {cartCount > 0 && <button className="primary-button tray-pay-button" type="button" disabled={isCheckingOut || isLoadingPickupSlots || !availablePickupSlots.some((slot) => selectedPickupWindow === 'lunch' ? slot.startTime >= '12:20' && slot.endTime <= '14:00' : slot.startTime >= '15:20' && slot.endTime <= '16:30')} onClick={() => setIsOrderPolicyOpen(true)}>Place order</button>}
        </div>
      </>
    )
  }

  async function handleCheckout() {
    const token = sessionStorage.getItem('studentToken')
    if (!token || cartItems.length === 0) return

    setIsCheckingOut(true)
    setCheckoutMessage('')
    setConfirmedSlot(null)
    setPickupConfirmation(null)
    setIsPaymentSuccessOpen(false)
    try {
      const startResponse = await fetch(apiUrl('/api/orders/checkout'), {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pickupWindow: selectedPickupWindow, items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })) }),
      })
      const startResult = await startResponse.json() as CheckoutStart & { message?: string }
      if (!startResponse.ok) throw new Error(startResult.message || 'Could not start checkout.')

      let checkoutReleased = false
      const releasePendingCheckout = () => {
        if (checkoutReleased) return
        checkoutReleased = true
        void fetch(apiUrl(`/api/orders/${startResult.orderId}/cancel`), {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        }).finally(() => {
          void fetch(apiUrl('/api/menu'))
            .then((response) => response.json() as Promise<{ items?: (Omit<MenuItem, 'id'> & { _id: string })[] }>)
            .then((result) => setMenuItems((result.items ?? []).map(({ _id, ...item }) => ({ ...item, id: _id }))))
            .catch(() => undefined)
        })
      }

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
          checkoutReleased = true
          try {
            const verifyResponse = await fetch(apiUrl(`/api/orders/${startResult.orderId}/verify-payment`), {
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
            setIsPaymentSuccessOpen(true)
            if (verifyResult.pickupToken) {
              if (verifyResult.pickupOtp) {
                setPickupOtps((current) => ({ ...current, [startResult.orderId]: verifyResult.pickupOtp as string }))
              }
              setPickupConfirmation({
                orderId: startResult.orderId,
                pickupToken: verifyResult.pickupToken,
                pickupOtp: verifyResult.pickupOtp,
                counterNumber: verifyResult.counterNumber,
                slot: verifyResult.slot,
                message: verifyResult.message,
              })
            }
            setCartQuantities({})
            setIsCartOpen(false)
            setCheckoutMessage('')
            void fetchStudentOrders(token)
              .then(setStudentOrders)
              .catch((error: unknown) => setOrdersError(error instanceof Error ? error.message : 'Could not refresh your orders.'))
          } catch (error: unknown) {
            setCheckoutMessage(error instanceof Error ? error.message : 'Could not confirm payment. Please check Wallet & Orders or contact the canteen.')
          } finally {
            setIsCheckingOut(false)
          }
        },
        modal: { ondismiss: () => { releasePendingCheckout(); setIsCheckingOut(false) } },
      })
      checkout.on('payment.failed', ({ error }) => {
        const details = [error?.reason, error?.code].filter(Boolean).join(' · ')
        const message = error?.description || 'Payment failed. Please try another payment method.'
        setCheckoutMessage(details ? `${message} (${details})` : message)
        checkout.close()
        setIsCheckingOut(false)
        releasePendingCheckout()
      })
      setIsOrderPolicyOpen(false)
      checkout.open()
    } catch (error: unknown) {
      setCheckoutMessage(error instanceof Error ? error.message : 'Could not reach checkout. Please try again.')
      setIsCheckingOut(false)
    }
  }

  useEffect(() => {
    async function loadMenu() {
      try {
        const response = await fetch(apiUrl('/api/menu'))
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
    const refreshMenuTimer = window.setInterval(() => void loadMenu(), 15000)
    return () => window.clearInterval(refreshMenuTimer)
  }, [])

  useEffect(() => {
    const token = sessionStorage.getItem('studentToken')

    if (!token) {
      setIsCheckingSession(false)
      return
    }

    async function restoreSession() {
      try {
        const response = await fetch(apiUrl('/api/auth/me'), {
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
      const response = await fetch(apiUrl(`/api/auth/${isSignup ? 'signup' : 'login'}`), {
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
    sessionStorage.removeItem('studentPickupOtps')
    setCartQuantities({})
    setPickupOtps({})
    setPickupConfirmation(null)
    setConfirmedSlot(null)
    setIsPaymentSuccessOpen(false)
    setIsCartOpen(false)
    setStudentOrders([])
    setOrdersError('')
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
      <section className={`dashboard${dashboardSection === 'home' && cartCount > 0 ? ' dashboard-has-cart' : ''}`} aria-label="Student dashboard">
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
        {cartNotice && <div className="cart-stock-notice" role="alert">{cartNotice}</div>}

        {dashboardSection === 'home' ? (
        <section className="home-specials" aria-label="Home and canteen menu">
          <div className="menu-hero">
            <div className="menu-hero-copy">
              <p className="dashboard-card-label">VIGNANA BHARATHI OFFICIAL MENU</p>
              <h1 className="menu-title">Fresh Tiffins, Puffs<br />&amp; Lunch Menu</h1>
              <p>Order from the Vignana Bharathi Institute of Technology canteen board. Filter the menu by meal type.</p>
              <a className="browse-menu-link" href="#college-menu">Browse Menu <span aria-hidden="true">&darr;</span></a>
            </div>
            <div className="next-break-card">
              <div className="break-card-heading">
                <span className="break-icon" aria-hidden="true">◷</span>
                <small>COLLEGE BREAKS</small>
              </div>
              <div className="break-time-row">
                <span>Lunch</span>
                <strong>12:20 PM–2:00 PM</strong>
              </div>
              <div className="break-time-row">
                <span>Snacks</span>
                <strong>3:20 PM–4:30 PM</strong>
              </div>
            </div>
          </div>

          {activeStudentOrders.map((order) => <button className="sample-order-banner" key={order._id} type="button" onClick={() => setSelectedStudentOrder(order)} aria-label={`Open active order ${order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : ''} details`}>
            <span className="sample-order-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Order'}</span>
            <div className="sample-order-copy">
              <small>YOUR ACTIVE ORDER</small>
              <strong>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')}</strong>
              <span>{order.slotId ? `${order.slotId.serviceDate} · ${order.slotId.startTime}–${order.slotId.endTime}` : 'Pickup time pending'} &bull; Counter {order.pickupCounterNumber ?? 'pending'}</span>
              {pickupOtps[order._id] && <span className="active-order-otp"><small>PICKUP OTP</small><strong>{pickupOtps[order._id]}</strong></span>}
            </div>
            <span className="order-status">{order.status}</span>
          </button>)}

          {selectedStudentOrder && <div className="order-detail-backdrop" role="presentation" onMouseDown={() => setSelectedStudentOrder(null)}>
            <section className="order-detail-modal" role="dialog" aria-modal="true" aria-labelledby="home-order-detail-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="menu-modal-close" type="button" onClick={() => setSelectedStudentOrder(null)} aria-label="Close order details">×</button>
              <p className="dashboard-card-label">YOUR CANTEEN ORDER</p>
              <div className="order-detail-heading"><div><h2 id="home-order-detail-title">{selectedStudentOrder.pickupTokenNumber ? `VB-${String(selectedStudentOrder.pickupTokenNumber).padStart(3, '0')}` : 'Order details'}</h2><small>{new Date(selectedStudentOrder.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></div><span className="order-status">{selectedStudentOrder.status}</span></div>
              <p className="order-detail-note">{selectedStudentOrder.status === 'Collected' ? 'Hope you enjoyed your meal!' : 'Your order is paid and in the canteen queue.'}</p>
              <div className="order-detail-items">{selectedStudentOrder.items.map((item) => <div key={`home-${selectedStudentOrder._id}-${item.name}`}><span>{item.name} <small>× {item.quantity}</small></span><strong>₹{((item.unitPricePaisa * item.quantity) / 100).toFixed(2)}</strong></div>)}</div>
              <div className="order-detail-total"><span>Total paid</span><strong>₹{(selectedStudentOrder.totalAmountPaisa / 100).toFixed(2)}</strong></div>
              <div className="order-detail-pickup"><span><small>Pickup time</small><strong>{selectedStudentOrder.slotId ? `${selectedStudentOrder.slotId.serviceDate} · ${selectedStudentOrder.slotId.startTime}–${selectedStudentOrder.slotId.endTime}` : 'Not assigned'}</strong></span><span><small>Counter</small><strong>{selectedStudentOrder.pickupCounterNumber ?? 'Pending'}</strong></span></div>
              {pickupOtps[selectedStudentOrder._id] && <div className="active-order-otp"><small>PICKUP OTP</small><strong>{pickupOtps[selectedStudentOrder._id]}</strong></div>}
              <button className="primary-button order-detail-done" type="button" onClick={() => setSelectedStudentOrder(null)}>Done</button>
            </section>
          </div>}

          <div className="menu-layout" id="college-menu">
            <section className="menu-section" aria-labelledby="menu-heading">
              <div className="menu-heading-row">
                <div>
                  <p className="dashboard-card-label">CAMPUS CANTEEN MENU</p>
                  <h2 id="menu-heading">All {menuItems.length} items</h2>
                  <p className="menu-count">Showing {visibleMenuItems.length} items</p>
                </div>
                <button className="tray-button" type="button" onClick={openCart}>Cart <span>({cartCount})</span></button>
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
                    <div className="menu-item-footer"><div><strong>₹{item.price}</strong><small className={item.stockQuantity <= 0 ? 'stock-sold-out' : 'stock-available'}>{item.stockQuantity <= 0 ? 'Sold out' : `${item.stockQuantity} available`}</small></div><button className={recentlyAddedItemId === item.id ? 'cart-add-success' : undefined} type="button" disabled={item.stockQuantity <= 0} onClick={() => changeCartQuantity(item.id, 1)}>{item.stockQuantity <= 0 ? 'Sold out' : cartQuantities[item.id] ? 'Add another' : 'Add to Cart'}</button></div>
                  </article>
                ))}
              </div>
            </section>

            <aside className="tray-card" id="student-cart" aria-labelledby="tray-heading">
              {renderCartContent('tray-heading')}
            </aside>
          </div>

          {cartCount > 0 && !isCartOpen && <div className="mobile-cart-bar">
            <button type="button" onClick={() => setIsCartOpen(true)} aria-label={`Open cart with ${cartCount} ${cartCount === 1 ? 'item' : 'items'}, subtotal ₹${cartSubtotal.toFixed(2)}`}>
              <span className="mobile-cart-summary"><strong>{cartCount} {cartCount === 1 ? 'item' : 'items'} in cart</strong><small>Subtotal ₹{cartSubtotal.toFixed(2)}</small></span>
              <span className="mobile-cart-action">View cart <b aria-hidden="true">→</b></span>
            </button>
          </div>}

          {isCartOpen && (
            <div className="mobile-cart-backdrop" role="presentation" onMouseDown={() => setIsCartOpen(false)}>
              <section className="mobile-cart-sheet" role="dialog" aria-modal="true" aria-labelledby="mobile-tray-heading" onMouseDown={(event) => event.stopPropagation()}>
                {renderCartContent('mobile-tray-heading', true)}
              </section>
            </div>
          )}

          {isOrderPolicyOpen && <div className="order-policy-backdrop" role="presentation" onMouseDown={() => setIsOrderPolicyOpen(false)}>
            <section className="order-policy-modal" role="dialog" aria-modal="true" aria-labelledby="order-policy-title" onMouseDown={(event) => event.stopPropagation()}>
              <button className="menu-modal-close" type="button" onClick={() => setIsOrderPolicyOpen(false)} aria-label="Close order confirmation">×</button>
              <p className="dashboard-card-label">BEFORE YOU PAY</p>
              <h2 id="order-policy-title">Please review your order</h2>
              <div className="order-policy-note"><strong>Cancellation policy</strong><p>After payment, orders cannot be cancelled and payments are non-refundable. Please check your items before continuing. This helps prevent prepared food from going to waste.</p></div>
              <aside className="food-waste-fact"><strong>Food waste fact</strong><p>UNEP estimates Indian households wasted about 55 kg of food per person in 2022.</p><small>Source: UNEP Food Waste Index Report 2024</small></aside>
              {checkoutMessage && <p className="form-message" role="alert">{checkoutMessage}</p>}
              <button className="primary-button order-policy-continue" type="button" disabled={isCheckingOut} onClick={() => void handleCheckout()}>{isCheckingOut ? 'Opening secure checkout…' : 'Continue to payment'}</button>
            </section>
          </div>}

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
                  <div className="menu-detail-action"><div><strong>₹{selectedMenuItem.price}</strong><small className={selectedMenuItem.stockQuantity <= 0 ? 'stock-sold-out' : 'stock-available'}>{selectedMenuItem.stockQuantity <= 0 ? 'Sold out' : `${selectedMenuItem.stockQuantity} available`}</small></div><button className={`primary-button ${recentlyAddedItemId === selectedMenuItem.id ? 'cart-add-success' : ''}`} type="button" disabled={selectedMenuItem.stockQuantity <= 0} onClick={() => { if (changeCartQuantity(selectedMenuItem.id, 1)) setSelectedMenuItem(null) }}>{selectedMenuItem.stockQuantity <= 0 ? 'Sold out' : 'Add to Cart'}</button></div>
                </div>
              </section>
            </div>
          )}

          {isPaymentSuccessOpen && confirmedSlot && (
            <div className="payment-success-backdrop" role="presentation" onMouseDown={() => setIsPaymentSuccessOpen(false)}>
              <section className="payment-success-modal" role="dialog" aria-modal="true" aria-labelledby="payment-success-title" onMouseDown={(event) => event.stopPropagation()}>
                <button className="menu-modal-close payment-success-close" type="button" onClick={() => setIsPaymentSuccessOpen(false)} aria-label="Close payment confirmation">×</button>
                <div className="receipt-brand"><span className="receipt-brand-mark">SC</span><span><strong>VBIT CAMPUS CANTEEN</strong><small>PAYMENT RECEIPT</small></span><b className="receipt-paid">PAID</b></div>
                <div className="receipt-confirmation"><span className="payment-success-check" aria-hidden="true">✓</span><h2 id="payment-success-title">Order confirmed</h2><p>Thank you for ordering with VBIT Campus Canteen!</p><small>Payment received successfully. Your food will be prepared for the selected pickup window.</small></div>
                <div className="receipt-divider" aria-hidden="true"><span /><i>✦</i><span /></div>
                {pickupConfirmation && <div className="payment-pickup-token"><span>Pickup token</span><strong>{pickupConfirmation.pickupToken}</strong><div className="receipt-token-details">{pickupConfirmation.pickupOtp && <small>OTP <b>{pickupConfirmation.pickupOtp}</b></small>}{pickupConfirmation.counterNumber && <small>Counter <b>{pickupConfirmation.counterNumber}</b></small>}</div></div>}
                <div className="payment-pickup-time"><span>Pickup window</span><strong>{confirmedSlot.serviceDate} · {confirmedSlot.startTime}–{confirmedSlot.endTime}</strong></div>
                <p className="receipt-note">Show your token and OTP at the pickup counter.</p>
                <button className="primary-button payment-success-button" type="button" onClick={() => setIsPaymentSuccessOpen(false)}>Done</button>
              </section>
            </div>
          )}

          <footer className="dashboard-footer"><span>Vignana Bharathi College Canteen &bull; Trupthi Block Ground Floor</span><span>Pre-order cutoff 15 mins before break &bull; Support Desk Ext. 402</span></footer>
        </section>
        ) : (
        <>
        <div className="dashboard-heading">
          <div>
            <p className="card-kicker">YOUR CAMPUS MEAL WALLET</p>
            <h1 className="dashboard-title">{student.name}'s<br /><span>Meal Wallet</span></h1>
            <p className="dashboard-description">Your campus canteen, ready when you are.</p>
          </div>
        </div>

        <p className="demo-note">Your paid orders appear here. Your cart stays separate so you can place another order anytime.</p>

        <div className="wallet-grid">
          <section className="wallet-card pickup-card" aria-labelledby="pickup-heading">
            <div className="wallet-card-heading"><div><p className="dashboard-card-label">ACTIVE ORDERS</p><h2 id="pickup-heading">Ready for pickup</h2></div><span>{activeStudentOrders.length} {activeStudentOrders.length === 1 ? 'order' : 'orders'}</span></div>
            {activeStudentOrders.length > 0 ? <div className="active-orders-list">{activeStudentOrders.map((order) => <button className="active-order-row" key={order._id} type="button" onClick={() => setSelectedStudentOrder(order)}><span className="sample-order-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Order'}</span><span className="active-order-row-copy"><strong>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')}</strong><small>{order.slotId?.serviceDate ?? 'Pickup time unavailable'} · Counter {order.pickupCounterNumber ?? 'pending'}</small>{pickupOtps[order._id] && <span className="active-order-otp"><small>PICKUP OTP</small><strong>{pickupOtps[order._id]}</strong></span>}</span><span className="order-status">{order.status}</span></button>)}</div> : <p className="pickup-order">No active orders. Place an order to see pickup details here.</p>}
          </section>

          <section className="wallet-card spend-card" aria-labelledby="spend-heading">
            <p className="dashboard-card-label">PAID ORDERS</p>
            <div className="spend-total"><h2 id="spend-heading">₹{(studentOrders.reduce((total, order) => total + order.totalAmountPaisa, 0) / 100).toFixed(2)}</h2><span>{studentOrders.length} {studentOrders.length === 1 ? 'order' : 'orders'}</span></div>
            <p className="spend-note">Total paid through online checkout</p>
          </section>
        </div>

        <section className="dashboard-section activity-section" aria-labelledby="activity-heading">
          <div className="section-heading">
            <div><p className="dashboard-card-label">ORDER HISTORY</p><h2 id="activity-heading">Your Orders</h2></div>
            <span className="section-note">Most recent first</span>
          </div>
          {isLoadingOrders ? <p className="orders-feedback" role="status">Loading your orders…</p> : ordersError ? <p className="orders-feedback orders-error" role="alert">{ordersError}</p> : collectedStudentOrders.length === 0 ? <p className="orders-feedback">No collected orders yet. Orders will appear here after pickup is confirmed.</p> : (
            <div className="student-orders-list">
              {collectedStudentOrders.map((order) => (
                <article className="student-order-card student-order-card-compact" key={order._id} role="button" tabIndex={0} aria-haspopup="dialog" onClick={() => setSelectedStudentOrder(order)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedStudentOrder(order) } }}>
                  <div className="student-order-one-line"><span className="student-order-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Order'}</span><strong>{order.items.map((item) => `${item.name} ×${item.quantity}`).join(', ')}</strong><span>Collected {order.pickupOtpUsedAt ? new Date(order.pickupOtpUsedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'time unavailable'}</span><span>₹{(order.totalAmountPaisa / 100).toFixed(2)}</span><span className="order-status">{order.status}</span><small>View details</small></div>
                </article>
              ))}
            </div>
          )}
        </section>

        {selectedStudentOrder && <div className="order-detail-backdrop" role="presentation" onMouseDown={() => setSelectedStudentOrder(null)}>
          <section className="order-detail-modal" role="dialog" aria-modal="true" aria-labelledby="order-detail-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="menu-modal-close" type="button" onClick={() => setSelectedStudentOrder(null)} aria-label="Close order details">×</button>
            <p className="dashboard-card-label">YOUR CANTEEN ORDER</p>
            <div className="order-detail-heading"><div><h2 id="order-detail-title">{selectedStudentOrder.pickupTokenNumber ? `VB-${String(selectedStudentOrder.pickupTokenNumber).padStart(3, '0')}` : 'Order details'}</h2><small>{new Date(selectedStudentOrder.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</small></div><span className="order-status">{selectedStudentOrder.status}</span></div>
            <p className="order-detail-note">{selectedStudentOrder.status === 'Collected' ? 'Hope you enjoyed your meal!' : 'Your order is paid and in the canteen queue.'}</p>
            <div className="order-detail-items">{selectedStudentOrder.items.map((item) => <div key={`${selectedStudentOrder._id}-${item.name}`}><span>{item.name} <small>× {item.quantity}</small></span><strong>₹{((item.unitPricePaisa * item.quantity) / 100).toFixed(2)}</strong></div>)}</div>
            <div className="order-detail-total"><span>Total paid</span><strong>₹{(selectedStudentOrder.totalAmountPaisa / 100).toFixed(2)}</strong></div>
            <div className="order-detail-pickup"><span><small>Pickup time</small><strong>{selectedStudentOrder.slotId ? `${selectedStudentOrder.slotId.serviceDate} · ${selectedStudentOrder.slotId.startTime}–${selectedStudentOrder.slotId.endTime}` : 'Not assigned'}</strong></span><span><small>Counter</small><strong>{selectedStudentOrder.pickupCounterNumber ?? 'Pending'}</strong></span></div>
            {pickupOtps[selectedStudentOrder._id] && <div className="active-order-otp"><small>PICKUP OTP</small><strong>{pickupOtps[selectedStudentOrder._id]}</strong></div>}
            <button className="primary-button order-detail-done" type="button" onClick={() => setSelectedStudentOrder(null)}>Done</button>
          </section>
        </div>}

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
                <p className="card-intro">Use your email address to continue.</p>
                <form className="login-form" onSubmit={handleSubmit}>
                  <label htmlFor="login-email">Email address</label>
                  <input id="login-email" name="email" type="email" autoComplete="email" placeholder="e.g. student@example.com" required />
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
                <p className="card-intro">Create your account with any valid email address.</p>
                <form className="login-form" onSubmit={handleSubmit}>
                  <label htmlFor="student-name">Full name</label>
                  <input id="student-name" name="name" type="text" autoComplete="name" placeholder="Enter your full name" required />
                  <label htmlFor="signup-email">Email address</label>
                  <input id="signup-email" name="email" type="email" autoComplete="email" placeholder="e.g. student@example.com" required />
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
