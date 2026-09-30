const { supabase } = require('../services/supabaseService')
const { syncUserToMongo } = require('../services/mongoSyncService')

const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  )

class AuthController {
  /**
   * Renders the unified login/signup page.
   */
  renderLogin(req, res) {
    res.send(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Connect to Zen Writer</title>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&display=swap" rel="stylesheet">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, #1b1924 0%, #0c0a10 100%);
      font-family: 'Outfit', system-ui, -apple-system, sans-serif;
      color: #eae7ee;
      overflow-x: hidden;
    }
    .container {
      position: relative;
      width: 100%;
      max-width: 420px;
      padding: 2.5rem;
      background: rgba(25, 22, 35, 0.55);
      border: 1px solid rgba(255, 255, 255, 0.05);
      border-radius: 20px;
      backdrop-filter: blur(20px);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
      animation: fadeIn 0.5s ease-out;
    }
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(15px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .logo-area {
      text-align: center;
      margin-bottom: 2rem;
    }
    h1 {
      font-size: 1.5rem;
      font-weight: 500;
      letter-spacing: -0.01em;
      background: linear-gradient(120deg, #ffffff 30%, #b5a9cc 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      margin-bottom: 0.25rem;
    }
    .subtitle {
      font-size: 0.85rem;
      color: rgba(234, 231, 238, 0.45);
      font-weight: 300;
    }
    .tabs {
      display: flex;
      background: rgba(255, 255, 255, 0.03);
      padding: 4px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.05);
      margin-bottom: 1.75rem;
    }
    .tab {
      flex: 1;
      text-align: center;
      padding: 0.5rem 0;
      font-size: 0.85rem;
      font-weight: 500;
      color: rgba(234, 231, 238, 0.5);
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.2s;
    }
    .tab.active {
      background: rgba(255, 255, 255, 0.06);
      color: #ffffff;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
    }
    .form-group {
      margin-bottom: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    label {
      font-size: 0.8rem;
      font-weight: 500;
      color: rgba(234, 231, 238, 0.6);
      letter-spacing: 0.02em;
    }
    input {
      width: 100%;
      padding: 0.75rem 1rem;
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 10px;
      color: #ffffff;
      font-family: inherit;
      font-size: 0.9rem;
      outline: none;
      transition: all 0.2s;
    }
    input:focus {
      border-color: #8b5cf6;
      background: rgba(255, 255, 255, 0.04);
      box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.15);
    }
    .btn-submit {
      width: 100%;
      padding: 0.8rem;
      background: linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%);
      border: none;
      border-radius: 10px;
      color: #ffffff;
      font-family: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(124, 58, 237, 0.25);
      transition: all 0.2s;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .btn-submit:hover {
      transform: translateY(-1px);
      box-shadow: 0 6px 16px rgba(124, 58, 237, 0.35);
    }
    .btn-submit:active {
      transform: translateY(0);
    }
    .btn-submit:disabled {
      opacity: 0.6;
      cursor: not-allowed;
      transform: none !important;
      box-shadow: none !important;
    }
    .divider-container {
      display: flex;
      align-items: center;
      margin: 1.75rem 0;
    }
    .divider-line {
      flex: 1;
      height: 1px;
      background: rgba(255, 255, 255, 0.08);
    }
    .divider-text {
      padding: 0 0.75rem;
      font-size: 0.75rem;
      color: rgba(234, 231, 238, 0.35);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .btn-google {
      width: 100%;
      padding: 0.75rem;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 10px;
      color: #eae7ee;
      font-family: inherit;
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      transition: all 0.2s;
    }
    .btn-google:hover {
      background: rgba(255, 255, 255, 0.06);
      border-color: rgba(255, 255, 255, 0.12);
    }
    .btn-google svg {
      width: 18px;
      height: 18px;
    }
    .alert-banner {
      padding: 0.75rem 1rem;
      background: rgba(239, 68, 68, 0.1);
      border: 1px solid rgba(239, 68, 68, 0.2);
      border-radius: 10px;
      color: #f87171;
      font-size: 0.8rem;
      margin-bottom: 1.25rem;
      display: none;
      animation: shake 0.3s ease-in-out;
    }
    @keyframes shake {
      0%, 100% { transform: translateX(0); }
      25% { transform: translateX(-4px); }
      75% { transform: translateX(4px); }
    }
    .info-banner {
      padding: 0.75rem 1rem;
      background: rgba(16, 185, 129, 0.1);
      border: 1px solid rgba(16, 185, 129, 0.2);
      border-radius: 10px;
      color: #34d399;
      font-size: 0.8rem;
      margin-bottom: 1.25rem;
      display: none;
    }
    .spinner {
      width: 16px;
      height: 16px;
      border: 2px solid rgba(255, 255, 255, 0.3);
      border-radius: 50%;
      border-top-color: #ffffff;
      animation: spin 0.8s linear infinite;
      display: none;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="logo-area">
      <h1>Zen Writer</h1>
      <div class="subtitle">Connect your writing workspace</div>
    </div>

    <div class="tabs">
      <div class="tab active" id="tab-signin" onclick="switchTab('signin')">Sign In</div>
      <div class="tab" id="tab-signup" onclick="switchTab('signup')">Sign Up</div>
    </div>

    <div class="alert-banner" id="alert-banner"></div>
    <div class="info-banner" id="info-banner"></div>

    <form id="auth-form" onsubmit="handleSubmit(event)">
      <div class="form-group">
        <label for="email">Email Address</label>
        <input type="email" id="email" required placeholder="you@example.com">
      </div>
      <div class="form-group">
        <label for="password">Password</label>
        <input type="password" id="password" required placeholder="••••••••" minlength="6">
      </div>
      <div class="form-group" id="confirm-password-group" style="display: none;">
        <label for="confirm-password">Confirm Password</label>
        <input type="password" id="confirm-password" placeholder="••••••••">
      </div>

      <button type="submit" class="btn-submit" id="btn-submit">
        <span class="spinner" id="btn-spinner"></span>
        <span id="btn-text">Sign In</span>
      </button>
    </form>

    <div class="divider-container">
      <div class="divider-line"></div>
      <div class="divider-text">or</div>
      <div class="divider-line"></div>
    </div>

    <button class="btn-google" onclick="handleGoogleLogin()">
      <svg viewBox="0 0 24 24">
        <path fill="#EA4335" d="M12 5.04c1.66 0 3.2.57 4.38 1.69l3.27-3.27C17.67 1.48 15.02 1 12 1 7.35 1 3.4 3.65 1.5 7.5l3.86 3C6.27 7.55 8.9 5.04 12 5.04z"/>
        <path fill="#4285F4" d="M23.49 12.27c0-.81-.07-1.59-.2-2.36H12v4.51h6.46c-.29 1.48-1.14 2.73-2.4 3.58l3.73 2.89c2.18-2.01 3.7-4.97 3.7-8.62z"/>
        <path fill="#FBBC05" d="M5.36 14.5c-.24-.72-.38-1.49-.38-2.3c0-.81.14-1.58.38-2.3L1.5 6.9C.54 8.82 0 10.97 0 13.2c0 2.23.54 4.38 1.5 6.3l3.86-3z"/>
        <path fill="#34A853" d="M12 23c3.24 0 5.97-1.07 7.96-2.91l-3.73-2.89c-1.03.69-2.35 1.1-4.23 1.1-3.1 0-5.73-2.51-6.64-5.46L1.5 15.8C3.4 19.65 7.35 23 12 23z"/>
      </svg>
      Continue with Google
    </button>
  </div>

  <script>
    let activeMode = 'signin';

    function switchTab(mode) {
      activeMode = mode;
      document.getElementById('tab-signin').classList.toggle('active', mode === 'signin');
      document.getElementById('tab-signup').classList.toggle('active', mode === 'signup');
      
      const confirmGroup = document.getElementById('confirm-password-group');
      const btnText = document.getElementById('btn-text');
      const confirmInput = document.getElementById('confirm-password');

      if (mode === 'signin') {
        confirmGroup.style.display = 'none';
        confirmInput.removeAttribute('required');
        btnText.textContent = 'Sign In';
      } else {
        confirmGroup.style.display = 'flex';
        confirmInput.setAttribute('required', 'true');
        btnText.textContent = 'Create Account';
      }
      
      // Clear messages
      hideAlert();
      hideInfo();
    }

    function showAlert(msg) {
      const banner = document.getElementById('alert-banner');
      banner.textContent = msg;
      banner.style.display = 'block';
    }

    function hideAlert() {
      document.getElementById('alert-banner').style.display = 'none';
    }

    function showInfo(msg) {
      const banner = document.getElementById('info-banner');
      banner.textContent = msg;
      banner.style.display = 'block';
    }

    function hideInfo() {
      document.getElementById('info-banner').style.display = 'none';
    }

    function handleGoogleLogin() {
      window.location.href = '/api/auth/login-url-redirect';
    }

    async function handleSubmit(e) {
      e.preventDefault();
      hideAlert();
      hideInfo();

      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;

      if (activeMode === 'signup') {
        const confirmPassword = document.getElementById('confirm-password').value;
        if (password !== confirmPassword) {
          showAlert('Passwords do not match');
          return;
        }
      }

      // Show spinner
      const submitBtn = document.getElementById('btn-submit');
      const spinner = document.getElementById('btn-spinner');
      submitBtn.disabled = true;
      spinner.style.display = 'block';

      try {
        const endpoint = activeMode === 'signin' ? '/api/auth/email-login' : '/api/auth/email-signup';
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password })
        });

        const data = await response.json();
        
        if (!response.ok) {
          throw new Error(data.error || 'Request failed');
        }

        if (activeMode === 'signup' && data.confirmationRequired) {
          showInfo('Confirmation email sent! Please check your inbox to confirm your account.');
          document.getElementById('password').value = '';
          if (document.getElementById('confirm-password')) {
            document.getElementById('confirm-password').value = '';
          }
        } else if (data.redirectUrl) {
          window.location.replace(data.redirectUrl);
        } else {
          showAlert('Authentication succeeded but server redirect details were missing');
        }

      } catch (err) {
        showAlert(err.message || 'An error occurred during authentication.');
      } finally {
        submitBtn.disabled = false;
        spinner.style.display = 'none';
      }
    }
  </script>
</body>
</html>
    `)
  }

  /**
   * Generates Google OAuth redirect URL and redirects browser directly.
   */
  async redirectGoogleLogin(req, res) {
    try {
      const backendUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${backendUrl}/api/auth/callback`,
          scopes: 'email profile openid',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent'
          },
          skipBrowserRedirect: true
        }
      })

      if (error) {
        console.error('[AuthController] Error generating Google OAuth URL:', error)
        return res.status(500).send(`Auth URL Error: ${error.message}`)
      }

      return res.redirect(data.url)
    } catch (err) {
      console.error('[AuthController] Exception in redirectGoogleLogin:', err)
      return res.status(500).send('Authentication could not be completed. Please try again.')
    }
  }

  /**
   * Generates the Google OAuth login URL from Supabase (keeps compatibility with direct client requests).
   */
  async getLoginUrl(req, res) {
    try {
      const backendUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${backendUrl}/api/auth/callback`,
          scopes: 'email profile openid',
          queryParams: {
            access_type: 'offline',
            prompt: 'consent'
          },
          skipBrowserRedirect: true
        }
      })

      if (error) {
        console.error('[AuthController] Error generating OAuth URL:', error)
        return res.status(500).json({ error: error.message })
      }

      return res.json({ url: data.url })
    } catch (err) {
      console.error('[AuthController] Exception in getLoginUrl:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  /**
   * Handles Email/Password sign up.
   */
  async handleEmailSignup(req, res) {
    try {
      const { email, password } = req.body
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' })
      }

      const { data, error } = await supabase.auth.signUp({ email, password })
      if (error) {
        console.error('[AuthController] Email Sign Up error:', error)
        return res.status(400).json({ error: error.message })
      }

      const backendUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`

      // Check if user was immediately logged in (email confirmation disabled in Supabase)
      if (data.session) {
        if (data.session.user) {
          await syncUserToMongo(data.session.user).catch((e) =>
            console.error('[MongoSync] Signup sync failed:', e.message)
          )
        }
        const successUrl = this.buildSuccessUrl(backendUrl, data.session)
        return res.json({ redirectUrl: successUrl.toString() })
      } else {
        // Confirmation email sent (user is still created in Supabase Auth table)
        if (data.user) {
          await syncUserToMongo(data.user).catch((e) =>
            console.error('[MongoSync] Signup sync failed:', e.message)
          )
        }
        return res.json({ confirmationRequired: true })
      }
    } catch (err) {
      console.error('[AuthController] Exception in handleEmailSignup:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  /**
   * Handles Email/Password sign in.
   */
  async handleEmailLogin(req, res) {
    try {
      const { email, password } = req.body
      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required' })
      }

      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        console.error('[AuthController] Email Sign In error:', error)
        return res.status(400).json({ error: error.message })
      }

      const backendUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`
      if (data.session && data.session.user) {
        await syncUserToMongo(data.session.user).catch((e) =>
          console.error('[MongoSync] Login sync failed:', e.message)
        )
      }
      const successUrl = this.buildSuccessUrl(backendUrl, data.session)

      return res.json({ redirectUrl: successUrl.toString() })
    } catch (err) {
      console.error('[AuthController] Exception in handleEmailLogin:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  /**
   * Refreshes an active session using a refresh_token (30-day window).
   */
  async handleRefresh(req, res) {
    try {
      const { refresh_token } = req.body
      if (!refresh_token) {
        return res.status(400).json({ error: 'refresh_token is required' })
      }

      const { data, error } = await supabase.auth.refreshSession({ refresh_token })
      if (error || !data.session) {
        console.error('[AuthController] Refresh session error:', error)
        return res.status(401).json({ error: 'Invalid or expired refresh token' })
      }

      if (data.session.user) {
        syncUserToMongo(data.session.user).catch((e) =>
          console.error('[MongoSync] Refresh sync failed:', e.message)
        )
      }

      return res.json({
        session: {
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
          user: data.session.user
        },
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user: data.session.user
      })
    } catch (err) {
      console.error('[AuthController] Exception in handleRefresh:', err)
      return res.status(500).json({ error: err.message })
    }
  }

  /**
   * Helper to format redirection parameters.
   */
  buildSuccessUrl(backendUrl, session) {
    const successUrl = new URL(`${backendUrl}/api/auth/success`)
    successUrl.searchParams.append('access_token', session.access_token || '')
    successUrl.searchParams.append('refresh_token', session.refresh_token || '')

    // Email credentials won't have Google provider tokens
    successUrl.searchParams.append('provider_token', session.provider_token || '')
    successUrl.searchParams.append('provider_refresh_token', session.provider_refresh_token || '')

    const email = session.user?.email || ''
    const name =
      session.user?.user_metadata?.full_name ||
      session.user?.user_metadata?.name ||
      email.split('@')[0]
    const id = session.user?.id || ''

    successUrl.searchParams.append('email', email)
    successUrl.searchParams.append('name', name)
    successUrl.searchParams.append('id', id)
    return successUrl
  }

  /**
   * Handles the Supabase redirect code callback.
   * Supports both PKCE (?code=) and Implicit (#access_token=) flows.
   */
  async handleCallback(req, res) {
    try {
      const { code, error: authError, error_description } = req.query

      if (authError || error_description) {
        console.error('[AuthController] Callback error:', authError, error_description)
        return res
          .status(400)
          .send(`Authentication failed: ${escapeHtml(error_description || authError)}`)
      }

      const backendUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get('host')}`

      if (code) {
        // PKCE flow - exchange code for session on the server
        const { data, error } = await supabase.auth.exchangeCodeForSession(code)
        if (error) {
          console.error('[AuthController] Error exchanging code for session:', error)
          return res.status(400).send(`Authentication failed: ${escapeHtml(error.message)}`)
        }

        if (data.session && data.session.user) {
          await syncUserToMongo(data.session.user).catch((e) =>
            console.error('[MongoSync] Callback sync failed:', e.message)
          )
        }
        const successUrl = this.buildSuccessUrl(backendUrl, data.session)
        return res.redirect(successUrl.toString())
      }

      // No code query parameter. It might be the implicit flow (tokens in hash).
      // Render a helper page that reads window.location.hash and redirects to /api/auth/success with those parameters.
      return res.send(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Processing Connection...</title>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&display=swap" rel="stylesheet">
  <style>
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0d0b11;
      font-family: 'Outfit', sans-serif;
      color: #eae7ee;
    }
    .loader {
      text-align: center;
    }
    .spinner {
      width: 40px;
      height: 40px;
      border: 3px solid rgba(139, 92, 246, 0.2);
      border-radius: 50%;
      border-top-color: #8b5cf6;
      animation: spin 1s ease-in-out infinite;
      margin: 0 auto 1.5rem;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    h1 { font-size: 1.2rem; font-weight: 400; color: rgba(234, 231, 238, 0.7); }
  </style>
</head>
<body>
  <div class="loader" id="loader-content">
    <div class="spinner"></div>
    <h1 id="status-title">Processing authentication callback...</h1>
  </div>
  <script>
    (function() {
      try {
        const hash = window.location.hash.substring(1);
        if (hash) {
          const params = new URLSearchParams(hash);
          const accessToken = params.get('access_token');
          if (accessToken) {
            // Redirect to success page as a query string parameter immediately
            window.location.replace('/api/auth/success?' + hash);
            return;
          }
        }
      } catch (e) {
        console.error('Implicit callback parsing error', e);
      }

      // If we fall through, set a timeout to show the error screen (give hash a moment to render if needed)
      setTimeout(function() {
        // Check hash one more time
        const hash2 = window.location.hash.substring(1);
        if (hash2) {
          const params2 = new URLSearchParams(hash2);
          const token2 = params2.get('access_token');
          if (token2) {
            window.location.replace('/api/auth/success?' + hash2);
            return;
          }
        }
        
        document.getElementById('loader-content').innerHTML = 
          '<h1>Connection Error</h1><p style="color:rgba(255,255,255,0.4);font-size:0.9rem;margin-top:0.5rem;">Could not extract session tokens from the callback URL.</p>';
      }, 1000);
    })();
  </script>
</body>
</html>
      `)
    } catch (err) {
      console.error('[AuthController] Exception in handleCallback:', err)
      return res.status(500).send(`Server error: ${err.message}`)
    }
  }

  // refreshGoogleToken removed — Drive sync replaced by Cloudflare R2.

  /**
   * Renders a connection success landing page.
   */
  renderSuccess(req, res) {
    const name = escapeHtml(
      req.query.name ||
        (typeof req.query.email === 'string' ? req.query.email.split('@')[0] : '') ||
        'User'
    )
    const email = escapeHtml(req.query.email || '')

    res.send(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Successfully Connected — Zen Writer</title>
  <link href="https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&display=swap" rel="stylesheet">
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, #1e1b29 0%, #0d0b11 100%);
      font-family: 'Outfit', system-ui, -apple-system, sans-serif;
      color: #eae7ee;
      overflow: hidden;
    }
    .wrapper {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 4rem 3rem;
      width: 100%;
      max-width: 460px;
      background: rgba(26, 22, 38, 0.45);
      border: 1px solid rgba(255, 255, 255, 0.05);
      border-radius: 24px;
      backdrop-filter: blur(16px);
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
      text-align: center;
      animation: slideUp 0.6s cubic-bezier(0.16, 1, 0.3, 1) both;
    }
    @keyframes slideUp {
      from { opacity: 0; transform: translateY(30px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .glow-circle {
      position: absolute;
      top: 0;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 180px;
      height: 180px;
      background: radial-gradient(circle, rgba(142, 68, 173, 0.25) 0%, rgba(0, 0, 0, 0) 70%);
      pointer-events: none;
    }
    .icon-container {
      position: relative;
      margin-bottom: 2rem;
      width: 72px;
      height: 72px;
      background: linear-gradient(135deg, #7c3aed 0%, #9333ea 100%);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 8px 24px rgba(124, 58, 237, 0.3);
      animation: pulseGlow 3s infinite ease-in-out;
    }
    @keyframes pulseGlow {
      0%, 100% { box-shadow: 0 8px 24px rgba(124, 58, 237, 0.3); }
      50% { box-shadow: 0 8px 36px rgba(124, 58, 237, 0.6); }
    }
    .icon-container svg {
      width: 32px;
      height: 32px;
      stroke: #ffffff;
      stroke-width: 2.5;
      fill: none;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .icon-container svg path {
      stroke-dasharray: 40;
      stroke-dashoffset: 40;
      animation: drawCheck 0.4s ease 0.4s forwards;
    }
    @keyframes drawCheck {
      to { stroke-dashoffset: 0; }
    }
    h1 {
      font-size: 1.6rem;
      font-weight: 500;
      letter-spacing: -0.02em;
      margin-bottom: 0.75rem;
      background: linear-gradient(120deg, #ffffff 30%, #b5a9cc 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
    p {
      color: rgba(234, 231, 238, 0.65);
      font-size: 0.95rem;
      font-weight: 300;
      line-height: 1.6;
      margin-bottom: 2rem;
    }
    .profile-info {
      display: inline-flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 0.75rem 1.5rem;
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid rgba(255, 255, 255, 0.04);
      border-radius: 12px;
      margin-bottom: 2.5rem;
      font-size: 0.85rem;
    }
    .profile-name {
      font-weight: 500;
      color: #9333ea;
    }
    .profile-email {
      color: rgba(234, 231, 238, 0.4);
    }
    .divider {
      width: 40px;
      height: 1px;
      background: rgba(255, 255, 255, 0.1);
      margin: 0 auto 1.5rem;
    }
    .btn-close {
      font-size: 0.8rem;
      color: rgba(234, 231, 238, 0.35);
      letter-spacing: 0.05em;
      text-transform: uppercase;
      font-weight: 500;
      text-decoration: none;
      transition: color 0.2s;
    }
    .btn-close:hover {
      color: rgba(234, 231, 238, 0.7);
    }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="glow-circle"></div>
    <div class="icon-container">
      <svg viewBox="0 0 24 24">
        <path d="M20 6L9 17l-5-5" />
      </svg>
    </div>
    <h1>Account Connected</h1>
    <p>Zen Writer successfully connected to your account.</p>
    
    <div class="profile-info">
      <span class="profile-name">${name}</span>
      ${email ? `<span class="profile-email">${email}</span>` : ''}
    </div>

    <div class="divider"></div>
    <a href="#" class="btn-close" onclick="window.close(); return false;">You can close this tab now</a>
  </div>
</body>
</html>
    `)
  }
}

module.exports = new AuthController()
