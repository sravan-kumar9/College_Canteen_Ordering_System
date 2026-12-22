import { useEffect, useState, type FormEvent } from 'react'

type Category = 'tiffins' | 'lunch' | 'puffs-snacks' | 'drinks'
type DietaryType = 'Veg' | 'Egg' | 'Non-Veg'

type MenuItem = {
  _id: string
  name: string
  description?: string
  price: number
  category: Category
  dietaryType?: DietaryType
  imageUrl?: string
  isAvailable: boolean
}

type MenuForm = {
  name: string
  description: string
  price: string
  category: Category
  dietaryType: DietaryType
  imageUrl: string
}

type ApiResult<T> = T & { message?: string }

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
  category: 'tiffins',
  dietaryType: 'Veg',
  imageUrl: '',
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('canteenToken') ?? '')
  const [items, setItems] = useState<MenuItem[]>([])
  const [form, setForm] = useState<MenuForm>(emptyForm)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  async function loadItems(authToken: string) {
    setIsLoading(true)
    setMessage('')
    try {
      const response = await fetch('/api/menu/manage', {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const result = (await response.json()) as ApiResult<{ items: MenuItem[] }>
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          sessionStorage.removeItem('canteenToken')
          setToken('')
        }
        throw new Error(result.message || 'Could not load menu items.')
      }
      setItems(result.items)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (token) void loadItems(token)
  }, [token])

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setIsSaving(true)
    setMessage('')
    try {
      const response = await fetch('/api/auth/login', {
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
    setForm({
      name: item.name,
      description: item.description ?? '',
      price: String(item.price),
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
      imageUrl: form.imageUrl || undefined,
      ...(form.category === 'drinks' ? { dietaryType: undefined } : {}),
    }
    try {
      const response = await fetch(editingId ? `/api/menu/${editingId}` : '/api/menu', {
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
      const response = await fetch(`/api/menu/${item._id}`, {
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

  function signOut() {
    sessionStorage.removeItem('canteenToken')
    setToken('')
    setItems([])
    setMessage('')
    setEditingId(null)
    setForm(emptyForm)
  }

  if (!token) {
    return (
      <main className="login-page">
        <section className="login-card">
          <div className="brand-mark">SC</div>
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
        <a className="brand" href="/" aria-label="Smart Canteen owner home"><span className="brand-mark small">SC</span><span><strong>Smart Canteen</strong><small>Owner workspace</small></span></a>
        <button type="button" className="signout-button" onClick={signOut}>Sign out</button>
      </header>

      <section className="page-heading">
        <div><p className="eyebrow">MENU MANAGEMENT</p><h1>Today’s menu</h1><p className="muted">Update what students can order from the canteen.</p></div>
        <div className="item-total"><strong>{items.length}</strong><span>menu items</span></div>
      </section>

      <div className="workspace-grid">
        <section className="panel editor-panel">
          <div className="panel-heading"><div><p className="eyebrow">{editingId ? 'UPDATE ITEM' : 'NEW ITEM'}</p><h2>{editingId ? 'Edit menu item' : 'Add to menu'}</h2></div></div>
          <form className="item-form" onSubmit={handleSave}>
            <label htmlFor="item-name">Item name</label>
            <input id="item-name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength={2} maxLength={100} required />
            <label htmlFor="item-description">Description <span className="optional">(optional)</span></label>
            <textarea id="item-description" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} maxLength={300} rows={3} placeholder="Add a short description" />
            <div className="form-row">
              <div><label htmlFor="item-price">Price (₹)</label><input id="item-price" type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></div>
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
              {editingId && <button type="button" className="quiet-button" onClick={() => { setEditingId(null); setForm(emptyForm) }}>Cancel</button>}
              <button className="primary-button" disabled={isSaving}>{isSaving ? 'Saving…' : editingId ? 'Save changes' : 'Add item'}</button>
            </div>
          </form>
          {message && <p className="notice" role="status">{message}</p>}
        </section>

        <section className="panel menu-panel">
          <div className="panel-heading"><div><p className="eyebrow">MENU CATALOG</p><h2>Menu items</h2></div><span className="live-pill">Shared live</span></div>
          {isLoading ? <p className="empty-message" role="status">Loading menu…</p> : items.length === 0 ? <p className="empty-message">No menu items yet. Add the first item using the form.</p> : (
            <div className="menu-list">
              {items.map((item) => (
                <article className={`menu-row ${item.isAvailable ? '' : 'unavailable'}`} key={item._id}>
                  <div className="item-initial">{item.name.slice(0, 1).toUpperCase()}</div>
                  <div className="item-copy"><div className="item-title"><h3>{item.name}</h3><strong>₹{item.price}</strong></div><p>{categories.find((category) => category.id === item.category)?.label}{item.dietaryType && <> <span>·</span> {item.dietaryType}</>}</p>{item.description && <p className="item-description">{item.description}</p>}<small className={item.isAvailable ? 'availability on' : 'availability'}>{item.isAvailable ? 'Available to students' : 'Hidden from student menu'}</small></div>
                  <div className="item-actions"><button type="button" className="edit-button" onClick={() => beginEdit(item)}>Edit</button><button type="button" className="availability-button" onClick={() => void toggleAvailability(item)}>{item.isAvailable ? 'Hide' : 'Show'}</button></div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <footer className="page-footer">Changes to availability appear in the student menu right away.</footer>
    </main>
  )
}

export default App
