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

function App() {
  const [screen, setScreen] = useState<'welcome' | 'choices' | 'login' | 'signup'>('welcome')
  const [message, setMessage] = useState('')
  const [student, setStudent] = useState<Student | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isCheckingSession, setIsCheckingSession] = useState(true)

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
    setStudent(null)
    setMessage('')
    setScreen('welcome')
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
            ) : student ? (
              <>
                <p className="card-kicker">YOU'RE SIGNED IN</p>
                <h2>Welcome, {student.name}</h2>
                <p className="card-intro">Signed in with {student.email}</p>
                <button className="primary-button" type="button" onClick={handleSignOut}>Sign out <span aria-hidden="true">&larr;</span></button>
              </>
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
    </main>
  )
}

export default App
