import { useState, type FormEvent } from 'react'
import './App.css'

function App() {
  const [showLogin, setShowLogin] = useState(false)
  const [message, setMessage] = useState('')

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('Student sign-in will be available when the server authentication is connected.')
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
            {showLogin ? (
              <>
                <p className="card-kicker">WELCOME BACK</p>
                <h2>Student sign in</h2>
                <p className="card-intro">Use your college account to continue.</p>
                <form className="login-form" onSubmit={handleSubmit}>
                  <label htmlFor="student-id">College email or student ID</label>
                  <input id="student-id" name="studentId" type="text" autoComplete="username" placeholder="e.g. student@vbiet.edu.in" required />
                  <label htmlFor="password">Password</label>
                  <input id="password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
                  <button className="primary-button form-button" type="submit">Sign in <span aria-hidden="true">→</span></button>
                  {message && <p className="form-message" role="status">{message}</p>}
                </form>
                <button className="text-button back-button" type="button" onClick={() => { setShowLogin(false); setMessage('') }}>← Back to welcome</button>
              </>
            ) : (
              <>
                <h2>Welcome to<br />your VBIT Canteen.</h2>
                <p className="card-intro">Sign in to explore the menu, place an order, and plan your pickup.</p>
                <button className="primary-button" type="button" onClick={() => setShowLogin(true)}>Get started <span aria-hidden="true">→</span></button>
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
