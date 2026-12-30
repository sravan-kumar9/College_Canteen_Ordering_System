import { useEffect, useState, type FormEvent } from 'react'

type Category = 'tiffins' | 'lunch' | 'puffs-snacks' | 'drinks'
type DietaryType = 'Veg' | 'Egg' | 'Non-Veg'

type MenuItem = {
  _id: string
  name: string
  description?: string
  price: number
  stockQuantity: number
  category: Category
  dietaryType?: DietaryType
  imageUrl?: string
  isAvailable: boolean
}

type MenuForm = {
  name: string
  description: string
  price: string
  stockQuantity: string
  category: Category
  dietaryType: DietaryType
  imageUrl: string
}

type PickupSlot = {
  _id: string
  serviceDate: string
  startTime: string
  endTime: string
  capacity: number
  reservedCount: number
  counterCapacity: number
  counterReservedCounts: number[]
  isActive: boolean
}

type OrderStatus = 'Paid' | 'Preparing' | 'Ready' | 'Collected'
type QueueOrder = {
  _id: string
  studentId: { name: string; email: string } | null
  items: { name: string; quantity: number }[]
  totalAmountPaisa: number
  status: OrderStatus
  paymentStatus: 'pending' | 'captured' | 'failed' | 'cancelled'
  pickupTokenNumber?: number
  pickupCounterNumber?: number
  pickupOtpUsedAt?: string
  slotId: { serviceDate: string; startTime: string; endTime: string } | null
  createdAt: string
}

type SlotForm = {
  serviceDate: string
  windowId: string
  capacity: string
}

type ApiResult<T> = T & { message?: string }
type DashboardStats = { totalOrders: number; collectedOrders: number; itemsSold: number; revenuePaisa: number }

const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`
}

const categories: { id: Category; label: string }[] = [
  { id: 'tiffins', label: 'Tiffins' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'puffs-snacks', label: 'Puffs & snacks' },
  { id: 'drinks', label: 'Drinks' },
]

const emptyForm: MenuForm = {
  name: '',
  description: '',
  price: '',
  stockQuantity: '0',
  category: 'tiffins',
  dietaryType: 'Veg',
  imageUrl: '',
}

const emptySlotForm: SlotForm = {
  serviceDate: '',
  windowId: '12:20-14:00',
  capacity: '10',
}

const pickupWindows = [
  { id: '12:20-14:00', startTime: '12:20', endTime: '14:00', label: '12:20 PM – 2:00 PM' },
  { id: '15:20-16:30', startTime: '15:20', endTime: '16:30', label: '3:20 PM – 4:30 PM' },
]

const collegeLogo = '/collegeLogo.png'

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('canteenToken') ?? '')
  const [items, setItems] = useState<MenuItem[]>([])
  const [slots, setSlots] = useState<PickupSlot[]>([])
  const [orders, setOrders] = useState<QueueOrder[]>([])
  const [completedOrders, setCompletedOrders] = useState<QueueOrder[]>([])
  const [selectedCounter, setSelectedCounter] = useState(1)
  const [form, setForm] = useState<MenuForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [isItemFormOpen, setIsItemFormOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [slotForm, setSlotForm] = useState<SlotForm>(emptySlotForm)
  const [slotMessage, setSlotMessage] = useState('')
  const [isLoadingSlots, setIsLoadingSlots] = useState(false)
  const [isSavingSlot, setIsSavingSlot] = useState(false)
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [isSavingOrderId, setIsSavingOrderId] = useState<string | null>(null)
  const [orderMessage, setOrderMessage] = useState('')
  const [pickupOtps, setPickupOtps] = useState<Record<string, string>>({})
  const [selectedOrder, setSelectedOrder] = useState<QueueOrder | null>(null)
  const [dashboardStats, setDashboardStats] = useState<DashboardStats>({ totalOrders: 0, collectedOrders: 0, itemsSold: 0, revenuePaisa: 0 })
  const [isMenuCatalogOpen, setIsMenuCatalogOpen] = useState(false)
  const [isKitchenQueueOpen, setIsKitchenQueueOpen] = useState(false)
  const [isOrderManagementOpen, setIsOrderManagementOpen] = useState(false)
  const [isCompletedOrdersOpen, setIsCompletedOrdersOpen] = useState(false)
  const [orderSearch, setOrderSearch] = useState('')
  const counterOrders = orders.filter((order) => order.pickupCounterNumber === selectedCounter)
  const normalizedOrderSearch = orderSearch.trim().toLowerCase()
  const visibleCounterOrders = counterOrders.filter((order) => {
    if (!normalizedOrderSearch) return true
    const tokenLabel = order.pickupTokenNumber ? `vb-${String(order.pickupTokenNumber).padStart(3, '0')}` : ''
    const searchableText = [order.studentId?.name, order.studentId?.email, tokenLabel, String(order.pickupTokenNumber ?? ''), order._id].filter(Boolean).join(' ').toLowerCase()
    return searchableText.includes(normalizedOrderSearch)
  })
  const kitchenOrders = [...orders].sort((first, second) => {
    const firstKey = first.slotId ? `${first.slotId.serviceDate}T${first.slotId.startTime}` : first.createdAt
    const secondKey = second.slotId ? `${second.slotId.serviceDate}T${second.slotId.startTime}` : second.createdAt
    return firstKey.localeCompare(secondKey) || first.createdAt.localeCompare(second.createdAt)
  })

  function handleAuthFailure(status: number) {
    if (status === 401 || status === 403) {
      sessionStorage.removeItem('canteenToken')
      setToken('')
    }
  }

  async function loadItems(authToken: string) {
    setIsLoading(true)
    setMessage('')
    try {
      const response = await fetch(apiUrl('/api/menu/manage'), {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const result = (await response.json()) as ApiResult<{ items: MenuItem[] }>
      if (!response.ok) {
        handleAuthFailure(response.status)
        throw new Error(result.message || 'Could not load menu items.')
      }
      setItems(result.items)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsLoading(false)
    }
  }

  async function loadSlots(authToken: string) {
    setIsLoadingSlots(true)
    setSlotMessage('')
    try {
      const response = await fetch(apiUrl('/api/slots/manage'), {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const result = (await response.json()) as ApiResult<{ slots: PickupSlot[] }>
      if (!response.ok) {
        handleAuthFailure(response.status)
        throw new Error(result.message || 'Could not load pickup slots.')
      }
      setSlots(result.slots)
    } catch (error: unknown) {
      setSlotMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsLoadingSlots(false)
    }
  }

  async function loadOrders(authToken: string) {
    setIsLoadingOrders(true)
    setOrderMessage('')
    try {
      const response = await fetch(apiUrl('/api/orders/manage'), {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const result = (await response.json()) as ApiResult<{ orders: QueueOrder[] }>
      if (!response.ok) {
        handleAuthFailure(response.status)
        throw new Error(result.message || 'Could not load the order queue.')
      }
      setOrders(result.orders)
    } catch (error: unknown) {
      setOrderMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsLoadingOrders(false)
    }
  }

  async function loadCompletedOrders(authToken: string) {
    try {
      const response = await fetch(apiUrl('/api/orders/completed'), { headers: { Authorization: `Bearer ${authToken}` } })
      const result = (await response.json()) as ApiResult<{ orders: QueueOrder[] }>
      if (!response.ok) {
        handleAuthFailure(response.status)
        throw new Error(result.message || 'Could not load completed orders.')
      }
      setCompletedOrders(result.orders)
    } catch (error: unknown) {
      setOrderMessage(error instanceof Error ? error.message : 'Could not load completed orders.')
    }
  }

  async function loadStats(authToken: string) {
    try {
      const response = await fetch(apiUrl('/api/orders/stats'), { headers: { Authorization: `Bearer ${authToken}` } })
      const result = (await response.json()) as ApiResult<DashboardStats>
      if (!response.ok) {
        handleAuthFailure(response.status)
        throw new Error(result.message || 'Could not load dashboard stats.')
      }
      setDashboardStats(result)
    } catch (error: unknown) {
      setOrderMessage(error instanceof Error ? error.message : 'Could not load dashboard stats.')
    }
  }

  async function updateOrderStatus(order: QueueOrder, status: 'Preparing' | 'Ready') {
    setIsSavingOrderId(order._id)
    setOrderMessage('')
    try {
      const response = await fetch(apiUrl(`/api/orders/${order._id}/status`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      })
      const result = (await response.json()) as ApiResult<{ message?: string }>
      if (!response.ok) throw new Error(result.message || 'Could not update the order status.')
      await loadOrders(token)
      await loadStats(token)
      setOrderMessage(`Order ${order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : ''} moved to ${status}.`)
    } catch (error: unknown) {
      setOrderMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsSavingOrderId(null)
    }
  }

  useEffect(() => {
    if (token) {
      void loadItems(token)
      void loadSlots(token)
      void loadOrders(token)
      void loadCompletedOrders(token)
      void loadStats(token)
    }
  }, [token])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setMessage('')
    try {
      const response = await fetch(apiUrl('/api/auth/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const result = (await response.json()) as ApiResult<{ token?: string; user?: { role: string } }>
      if (!response.ok || !result.token || result.user?.role !== 'canteen') {
        throw new Error(response.ok ? 'This account does not have canteen owner access.' : result.message || 'Could not sign in.')
      }
      sessionStorage.setItem('canteenToken', result.token)
      setToken(result.token)
      setPassword('')
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsSaving(false)
    }
  }

  function beginEdit(item: MenuItem) {
    setEditingId(item._id)
    setIsItemFormOpen(true)
    setForm({
      name: item.name,
      description: item.description ?? '',
      price: String(item.price),
      stockQuantity: String(item.stockQuantity ?? 0),
      category: item.category,
      dietaryType: item.dietaryType ?? 'Veg',
      imageUrl: item.imageUrl ?? '',
    })
    setMessage('')
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setMessage('')
    const body = {
      ...form,
      price: Number(form.price),
      stockQuantity: Number(form.stockQuantity),
      imageUrl: form.imageUrl || undefined,
      ...(form.category === 'drinks' ? { dietaryType: undefined } : {}),
    }
    try {
      const response = await fetch(apiUrl(editingId ? `/api/menu/${editingId}` : '/api/menu'), {
        method: editingId ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      })
      const result = (await response.json()) as ApiResult<{ item?: MenuItem; errors?: Record<string, string[]> }>
      if (!response.ok) {
        const fieldMessage = Object.values(result.errors ?? {}).flat().join(' ')
        throw new Error(fieldMessage || result.message || 'Could not save menu item.')
      }
      setForm(emptyForm)
      setEditingId(null)
      setIsItemFormOpen(false)
      await loadItems(token)
      setMessage(editingId ? 'Menu item updated.' : 'Menu item added.')
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsSaving(false)
    }
  }

  async function toggleAvailability(item: MenuItem) {
    setMessage('')
    try {
      const response = await fetch(apiUrl(`/api/menu/${item._id}`), {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ isAvailable: !item.isAvailable }),
      })
      const result = (await response.json()) as ApiResult<{ message?: string }>
      if (!response.ok) throw new Error(result.message || 'Could not update availability.')
      await loadItems(token)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    }
  }

  async function deleteMenuItem(item: MenuItem) {
    if (!window.confirm(`Delete “${item.name}” from the menu?`)) return
    setMessage('')
    try {
      const response = await fetch(apiUrl(`/api/menu/${item._id}`), { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } })
      const result = (await response.json()) as ApiResult<{ message?: string }>
      if (!response.ok) throw new Error(result.message || 'Could not delete menu item.')
      if (editingId === item._id) {
        setEditingId(null)
        setIsItemFormOpen(false)
        setForm(emptyForm)
      }
      await loadItems(token)
      setMessage(`${item.name} deleted.`)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    }
  }

  async function handleCreateSlot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSavingSlot(true)
    setSlotMessage('')
    try {
      const response = await fetch(apiUrl('/api/slots'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          serviceDate: slotForm.serviceDate,
          ...pickupWindows.find((window) => window.id === slotForm.windowId),
          capacity: Number(slotForm.capacity),
        }),
      })
      const result = (await response.json()) as ApiResult<{ slotsCreated?: number }>
      if (!response.ok) throw new Error(result.message || 'Could not create pickup slot.')
      setSlotForm(emptySlotForm)
      await loadSlots(token)
      setSlotMessage('Pickup slot added.')
    } catch (error: unknown) {
      setSlotMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsSavingSlot(false)
    }
  }

  async function verifyPickup(event: FormEvent<HTMLFormElement>, order: QueueOrder) {
    event.preventDefault()
    setIsSavingOrderId(order._id)
    setOrderMessage('')
    try {
      const response = await fetch(apiUrl(`/api/orders/${order._id}/verify-pickup`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ otp: pickupOtps[order._id] ?? '' }),
      })
      const result = (await response.json()) as ApiResult<{ message?: string }>
      if (!response.ok) throw new Error(result.message || 'Could not verify the pickup OTP.')
      setPickupOtps((current) => ({ ...current, [order._id]: '' }))
      await loadOrders(token)
      await loadCompletedOrders(token)
      await loadStats(token)
      setOrderMessage(`Token VB-${String(order.pickupTokenNumber ?? 0).padStart(3, '0')} collected successfully.`)
    } catch (error: unknown) {
      setOrderMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsSavingOrderId(null)
    }
  }

  function signOut() {
    sessionStorage.removeItem('canteenToken')
    setToken('')
    setItems([])
    setSlots([])
    setOrders([])
    setPickupOtps({})
    setMessage('')
    setEditingId(null)
    setForm(emptyForm)
    setSlotForm(emptySlotForm)
  }

  if (!token) {
    return (
      <main className="login-page">
        <section className="login-card">
          <img src={collegeLogo} alt="Vignana Bharathi Institute of Technology logo" className="brand-logo login-brand-logo" />
          <p className="eyebrow">CANTEEN OWNER</p>
          <h1>Welcome back</h1>
          <p className="muted">Sign in to manage today’s menu and availability.</p>
          <form onSubmit={handleLogin} className="login-form">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
            <label htmlFor="password">Password</label>
            <input id="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
            <button className="primary-button" disabled={isSaving}>{isSaving ? 'Signing in…' : 'Sign in'}</button>
          </form>
          {message && <p className="notice" role="alert">{message}</p>}
        </section>
      </main>
    )
  }

  return (
    <main className="admin-page">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Vignana Bharathi Institute of Technology canteen owner home"><img src={collegeLogo} alt="Vignana Bharathi Institute of Technology logo" className="brand-logo" /><span><strong>Vignana Bharathi Institute of Technology</strong><small>Campus Canteen · Owner workspace</small></span></a>
        <button type="button" className="signout-button" onClick={signOut}>Sign out</button>
      </header>

      <section className="page-heading">
        <div><p className="eyebrow">MENU MANAGEMENT</p><h1>Today’s menu</h1><p className="muted">Update what students can order from the canteen.</p></div>
        <div className="item-total"><strong>{items.length}</strong><span>menu items</span></div>
      </section>

      <section className="stats-grid" aria-label="Today’s canteen summary">
        <article className="stat-card"><span>Today’s orders</span><strong>{dashboardStats.totalOrders}</strong><small>Paid and collected</small></article>
        <article className="stat-card"><span>Items sold</span><strong>{dashboardStats.itemsSold}</strong><small>Across today’s orders</small></article>
        <article className="stat-card"><span>Collected</span><strong>{dashboardStats.collectedOrders}</strong><small>Completed pickups</small></article>
        <article className="stat-card"><span>Revenue</span><strong>₹{(dashboardStats.revenuePaisa / 100).toFixed(2)}</strong><small>Today’s paid orders</small></article>
      </section>

      <div className="workspace-grid">
        <div className={editingId ? 'edit-modal-backdrop' : 'editor-panel-container'}>
        <section
          className={`panel editor-panel ${isItemFormOpen ? 'editor-panel-open' : ''}`}
          role={editingId ? 'dialog' : undefined}
          aria-modal={editingId ? true : undefined}
          aria-labelledby={editingId ? 'menu-editor-title' : undefined}
        >
          <div className="panel-heading">
            <div><p className="eyebrow">{editingId ? 'UPDATE ITEM' : 'MENU ITEMS'}</p><h2 id={editingId ? 'menu-editor-title' : undefined}>{editingId ? 'Edit menu item' : 'Add to menu'}</h2></div>
            <button
              type="button"
              className="primary-button item-form-toggle"
              aria-expanded={isItemFormOpen}
              aria-controls="menu-item-form"
              onClick={() => {
                if (isItemFormOpen && editingId) {
                  setEditingId(null)
                  setForm(emptyForm)
                }
                setIsItemFormOpen(!isItemFormOpen)
                setMessage('')
              }}
            >{isItemFormOpen ? 'Close' : 'Add item'}</button>
          </div>
          {isItemFormOpen && <form id="menu-item-form" className="item-form" onSubmit={handleSave}>
            <label htmlFor="item-name">Item name</label>
            <input id="item-name" autoFocus={Boolean(editingId)} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={100} required />
            <label htmlFor="item-description">Description <span className="optional">(optional)</span></label>
            <textarea id="item-description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={300} rows={3} placeholder="Add a short description" />
            <div className="form-row">
              <div><label htmlFor="item-price">Price (₹)</label><input id="item-price" type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></div>
              <div><label htmlFor="item-stock">Stock quantity</label><input id="item-stock" type="number" min="0" step="1" value={form.stockQuantity} onChange={(event) => setForm({ ...form, stockQuantity: event.target.value })} required /></div>
            </div>
            <div className="form-row">
              <div><label htmlFor="item-category">Category</label><select id="item-category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value as Category })}>{categories.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}</select></div>
            </div>
            {form.category !== 'drinks' && <>
              <label htmlFor="dietary-type">Dietary type</label>
              <select id="dietary-type" value={form.dietaryType} onChange={(event) => setForm({ ...form, dietaryType: event.target.value as DietaryType })}>
                <option>Veg</option><option>Egg</option><option>Non-Veg</option>
              </select>
            </>}
            <label htmlFor="item-image">Image URL <span className="optional">(optional)</span></label>
            <input id="item-image" type="url" value={form.imageUrl} onChange={(event) => setForm({ ...form, imageUrl: event.target.value })} placeholder="https://…" />
            <div className="form-actions">
              {editingId && <button type="button" className="quiet-button" onClick={() => { setEditingId(null); setForm(emptyForm); setIsItemFormOpen(false) }}>Cancel</button>}
              <button className="primary-button" disabled={isSaving}>{isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Add item'}</button>
            </div>
          </form>}
          {message && <p className="notice" role="status">{message}</p>}
        </section>
        </div>

        <section className="panel menu-panel">
          <div className="panel-heading"><div><p className="eyebrow">MENU CATALOG</p><h2>Menu items</h2></div><div className="panel-heading-actions"><span className="live-pill">Shared live</span><button type="button" className="quiet-button" onClick={() => setIsMenuCatalogOpen((open) => !open)} aria-expanded={isMenuCatalogOpen}>{isMenuCatalogOpen ? 'Minimize' : 'Show menu'}</button></div></div>
          {isMenuCatalogOpen && (isLoading ? <p className="empty-message" role="status">Loading menu…</p> : items.length === 0 ? <p className="empty-message">No menu items yet. Add the first item using the form.</p> : (
            <div className="menu-list">
              {items.map((item) => (
                <article className={`menu-row ${item.isAvailable ? '' : 'unavailable'}`} key={item._id}>
                  {item.imageUrl ? <img className="item-thumbnail" src={item.imageUrl} alt="" /> : <div className="item-initial">{item.name.slice(0, 1).toUpperCase()}</div>}
                  <div className="item-copy"><div className="item-title"><h3>{item.name}</h3><strong>₹{item.price}</strong></div><p>{categories.find((category) => category.id === item.category)?.label}{item.dietaryType && <> <span>·</span> {item.dietaryType}</>}</p>{item.description && <p className="item-description">{item.description}</p>}<small className={item.stockQuantity > 0 ? 'availability on' : 'availability'}>{item.stockQuantity > 0 ? `${item.stockQuantity} in stock` : 'Out of stock'} · {item.isAvailable ? 'Available to students' : 'Hidden from student menu'}</small></div>
                  <div className="item-actions"><button type="button" className="edit-button" onClick={() => beginEdit(item)}>Edit</button><button type="button" className="availability-button" onClick={() => void toggleAvailability(item)}>{item.isAvailable ? 'Hide' : 'Show'}</button><button type="button" className="delete-button" onClick={() => void deleteMenuItem(item)}>Delete</button></div>
                </article>
              ))}
            </div>
          ))}
        </section>
      </div>

      <section className="panel slots-panel">
        <div className="panel-heading"><div><p className="eyebrow">AUTOMATIC PICKUP ASSIGNMENT</p><h2>Pickup slots</h2></div><span className="live-pill">Owner managed</span></div>
        <p className="muted slots-intro">Add a lunch or snack window. It will be divided into five-minute slots and assigned to the least-full counter after payment.</p>
        <div className="slots-layout">
          <form className="slot-form" onSubmit={handleCreateSlot}>
            <label htmlFor="slot-date">Date</label>
            <input id="slot-date" type="date" value={slotForm.serviceDate} onChange={(event) => setSlotForm({ ...slotForm, serviceDate: event.target.value })} required />
            <label htmlFor="slot-window">Pickup window</label>
            <select id="slot-window" value={slotForm.windowId} onChange={(event) => setSlotForm({ ...slotForm, windowId: event.target.value })}>
              {pickupWindows.map((window) => <option key={window.id} value={window.id}>{window.label}</option>)}
            </select>
            <label htmlFor="slot-capacity">Orders per counter, per five-minute slot (max 10)</label>
            <input id="slot-capacity" type="number" min="1" max="10" step="1" value={slotForm.capacity} onChange={(event) => setSlotForm({ ...slotForm, capacity: event.target.value })} required />
            <button className="primary-button" disabled={isSavingSlot}>{isSavingSlot ? 'Adding slot…' : 'Add pickup slot'}</button>
          </form>
        </div>
        {slotMessage && <p className="notice" role="status">{slotMessage}</p>}
      </section>

      <section className="panel kitchen-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">KITCHEN PREPARATION QUEUE</p><h2>Prepare orders in this sequence</h2></div>
          <div className="panel-heading-actions"><span className="live-pill">Pickup time order</span><button type="button" className="quiet-button" onClick={() => setIsKitchenQueueOpen((open) => !open)} aria-expanded={isKitchenQueueOpen}>{isKitchenQueueOpen ? 'Minimize' : 'Show queue'}</button></div>
        </div>
        {isKitchenQueueOpen && <>
          <p className="muted orders-intro">Use this list to prepare and arrange every active order before students reach the pickup counter.</p>
          {isLoadingOrders ? <p className="empty-message" role="status">Loading kitchen queue…</p> : kitchenOrders.length === 0 ? <p className="empty-message">No active orders to prepare.</p> : (
            <div className="kitchen-queue">
              {kitchenOrders.map((order, index) => (
                <article className="kitchen-order" key={order._id}>
                  <div className="kitchen-sequence">{index + 1}</div>
                  <div className="kitchen-order-main">
                    <div className="kitchen-order-heading"><div><p className="queue-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Token pending'}</p><h3>{order.studentId?.name ?? 'Student'}</h3></div><span className={`queue-status status-${order.status.toLowerCase()}`}>{order.status}</span></div>
                    <p className="kitchen-items">{order.items.map((item) => `${item.name} × ${item.quantity}`).join(' · ')}</p>
                    <div className="kitchen-meta"><span><strong>Pickup</strong>{order.slotId ? `${order.slotId.serviceDate} · ${order.slotId.startTime}–${order.slotId.endTime}` : 'Slot unavailable'}</span><span><strong>Counter</strong>{order.pickupCounterNumber ? `Counter ${order.pickupCounterNumber}` : 'Not assigned'}</span><span><strong>Order ID</strong>{order._id.slice(-8)}</span></div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>}
      </section>

      <section className="panel orders-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">ORDER MANAGEMENT</p><h2>Orders and pickup verification</h2></div>
          <div className="panel-heading-actions"><button type="button" className="quiet-button" onClick={() => setIsOrderManagementOpen((open) => !open)} aria-expanded={isOrderManagementOpen}>{isOrderManagementOpen ? 'Minimize' : 'Show orders'}</button><button type="button" className="quiet-button" onClick={() => void loadOrders(token)} disabled={isLoadingOrders}>{isLoadingOrders ? 'Refreshing…' : 'Refresh queue'}</button></div>
        </div>
        {isOrderManagementOpen && <>
          <p className="muted orders-intro">Filter the live queue by counter and open any order for complete pickup and payment details.</p>
          <div className="counter-tabs" role="group" aria-label="Filter orders by pickup counter">
            {[1, 2, 3].map((counterNumber) => {
              const activeCount = orders.filter((order) => order.pickupCounterNumber === counterNumber && order.status !== 'Collected').length
              return <button key={counterNumber} type="button" className={`counter-tab ${selectedCounter === counterNumber ? 'counter-tab-active' : ''}`} aria-pressed={selectedCounter === counterNumber} onClick={() => setSelectedCounter(counterNumber)}><span>Counter {counterNumber}</span><small>{activeCount} {activeCount === 1 ? 'order' : 'orders'}</small></button>
            })}
          </div>
          <div className="order-search-row">
            <label htmlFor="counter-order-search">Search Counter {selectedCounter} orders</label>
            <input id="counter-order-search" type="search" value={orderSearch} onChange={(event) => setOrderSearch(event.target.value)} placeholder="Search by name, email, token, or order ID" />
          </div>
          {isLoadingOrders ? <p className="empty-message" role="status">Loading orders…</p> : counterOrders.length === 0 ? <p className="empty-message">No orders assigned to Counter {selectedCounter} yet.</p> : visibleCounterOrders.length === 0 ? <p className="empty-message">No matching orders found.</p> : (
            <div className="order-queue">
              {visibleCounterOrders.map((order) => (
                <article className="queue-order" key={order._id}>
                <div className="queue-order-heading">
                  <div>
                    <p className="queue-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Token pending'}</p>
                    <h3>{order.studentId?.name ?? 'Student'}</h3>
                    <small>{order.studentId?.email ?? 'Student account unavailable'}</small>
                  </div>
                  <span className={`queue-status status-${order.status.toLowerCase()}`}>{order.status}</span>
                </div>
                <button type="button" className="queue-details-button" onClick={() => setSelectedOrder(order)}>View full order details</button>
                <p className="queue-items">{order.items.map((item) => `${item.name} × ${item.quantity}`).join(' · ')}</p>
                <div className="queue-details">
                  <span><strong>Pickup</strong>{order.slotId ? `${order.slotId.serviceDate} · ${order.slotId.startTime}–${order.slotId.endTime}` : 'Slot unavailable'}</span>
                  <span><strong>Counter</strong>{order.pickupCounterNumber ? `Counter ${order.pickupCounterNumber}` : 'Not assigned'}</span>
                  <span><strong>Total</strong>₹{(order.totalAmountPaisa / 100).toFixed(2)}</span>
                </div>
                <div className="order-status-actions">
                  {order.status === 'Paid' && <button type="button" className="quiet-button" disabled={isSavingOrderId === order._id} onClick={() => void updateOrderStatus(order, 'Preparing')}>Start preparing</button>}
                  {order.status === 'Preparing' && <button type="button" className="quiet-button" disabled={isSavingOrderId === order._id} onClick={() => void updateOrderStatus(order, 'Ready')}>Mark ready</button>}
                </div>
                {order.status !== 'Collected' && <form className="pickup-verify-form" onSubmit={(event) => void verifyPickup(event, order)}>
                  <label htmlFor={`pickup-otp-${order._id}`}>Student pickup OTP</label>
                  <input id={`pickup-otp-${order._id}`} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="Six-digit OTP" value={pickupOtps[order._id] ?? ''} onChange={(event) => setPickupOtps((current) => ({ ...current, [order._id]: event.target.value.replace(/\D/g, '').slice(0, 6) }))} required />
                  <button type="submit" className="primary-button" disabled={isSavingOrderId === order._id || (pickupOtps[order._id] ?? '').length !== 6}>{isSavingOrderId === order._id ? 'Verifying…' : 'Verify OTP & mark completed'}</button>
                </form>}
                {order.status === 'Collected' && <p className="collected-note">Pickup OTP accepted. Order collected.</p>}
                </article>
              ))}
            </div>
          )}
          {orderMessage && <p className="notice" role="status">{orderMessage}</p>}
        </>}
      </section>
      <section className="panel completed-orders-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">COMPLETED ORDERS</p><h2>Delivered and collected orders</h2></div>
          <div className="panel-heading-actions"><span className="live-pill">{completedOrders.length} completed</span><button type="button" className="quiet-button" onClick={() => setIsCompletedOrdersOpen((open) => !open)} aria-expanded={isCompletedOrdersOpen}>{isCompletedOrdersOpen ? 'Minimize' : 'Show orders'}</button></div>
        </div>
        {isCompletedOrdersOpen && (completedOrders.length === 0 ? <p className="empty-message">No collected orders yet.</p> : (
          <div className="order-queue">
            {completedOrders.map((order) => (
              <article className="queue-order completed-order" key={order._id}>
                <div className="queue-order-heading"><div><p className="queue-token">{order.pickupTokenNumber ? `VB-${String(order.pickupTokenNumber).padStart(3, '0')}` : 'Order'}</p><h3>{order.studentId?.name ?? 'Student'}</h3><small>{order.studentId?.email ?? 'Student account unavailable'}</small></div><span className="queue-status status-collected">Collected</span></div>
                <button type="button" className="queue-details-button" onClick={() => setSelectedOrder(order)}>View full order details</button>
                <p className="queue-items">{order.items.map((item) => `${item.name} × ${item.quantity}`).join(' · ')}</p>
                <div className="queue-details"><span><strong>Collected at</strong>{order.pickupOtpUsedAt ? new Date(order.pickupOtpUsedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'Not recorded'}</span><span><strong>Counter</strong>{order.pickupCounterNumber ? `Counter ${order.pickupCounterNumber}` : 'Not assigned'}</span><span><strong>Total</strong>₹{(order.totalAmountPaisa / 100).toFixed(2)}</span></div>
              </article>
            ))}
          </div>
        ))}
      </section>
      {selectedOrder && <div className="order-detail-backdrop" role="presentation" onMouseDown={() => setSelectedOrder(null)}>
        <section className="admin-order-modal" role="dialog" aria-modal="true" aria-labelledby="admin-order-title" onMouseDown={(event) => event.stopPropagation()}>
          <button type="button" className="modal-close-button" onClick={() => setSelectedOrder(null)} aria-label="Close order details">×</button>
          <p className="eyebrow">ORDER DETAILS</p>
          <h2 id="admin-order-title">{selectedOrder.pickupTokenNumber ? `VB-${String(selectedOrder.pickupTokenNumber).padStart(3, '0')}` : 'Order'}</h2>
          <div className="admin-order-info-grid">
            <span><small>Order ID</small><strong>{selectedOrder._id}</strong></span>
            <span><small>Placed</small><strong>{new Date(selectedOrder.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</strong></span>
            <span><small>Student</small><strong>{selectedOrder.studentId?.name ?? 'Unavailable'}</strong></span>
            <span><small>Email</small><strong>{selectedOrder.studentId?.email ?? 'Unavailable'}</strong></span>
            <span><small>Pickup slot</small><strong>{selectedOrder.slotId ? `${selectedOrder.slotId.serviceDate} · ${selectedOrder.slotId.startTime}–${selectedOrder.slotId.endTime}` : 'Unavailable'}</strong></span>
            <span><small>Counter</small><strong>{selectedOrder.pickupCounterNumber ? `Counter ${selectedOrder.pickupCounterNumber}` : 'Not assigned'}</strong></span>
            <span><small>Order status</small><strong>{selectedOrder.status}</strong></span>
            <span><small>Payment</small><strong>{selectedOrder.paymentStatus}</strong></span>
          </div>
          <div className="admin-order-items">{selectedOrder.items.map((item) => <div key={`${selectedOrder._id}-${item.name}`}><span>{item.name} × {item.quantity}</span></div>)}</div>
          <div className="admin-order-total"><span>Total paid</span><strong>₹{(selectedOrder.totalAmountPaisa / 100).toFixed(2)}</strong></div>
          <button type="button" className="primary-button" onClick={() => setSelectedOrder(null)}>Close</button>
        </section>
      </div>}
      <footer className="page-footer">Changes to availability appear in the student menu right away.</footer>
    </main>
  )
}

export default App
