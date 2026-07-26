### 1. Authentication React Context & Interceptor Layer (`/client/src/context/AuthContext.tsx`)

**Reasoning:** Manages the active login token and decoded role configurations globally across reloads. It sets up an automated Axios interceptor pipeline to attach the JWT token to outgoing requests and flush state instantly on `401 Unauthorized` responses.

```typescript
import React, { createContext, useContext, useState, useEffect } from 'react';
import axios from 'axios';

export interface UserPayload {
  sub: string;
  role: 'ADMIN' | 'OPERATOR' | 'VENDOR';
  eventId?: string;
}

interface AuthContextType {
  token: string | null;
  user: UserPayload | null;
  login: (token: string, user: UserPayload) => void;
  logout: () => void;
  isLoading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [user, setUser] = useState<UserPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (token) {
      try {
        const base64Url = token.split('.')[1];
        const payload = JSON.parse(window.atob(base64Url));
        setUser(payload);
      } catch (e) {
        logout();
      }
    }
    setIsLoading(false);
  }, [token]);

  // Set up request interceptors dynamically
  useEffect(() => {
    const reqInterceptor = api.interceptors.request.use((config) => {
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
      return config;
    });

    const resInterceptor = api.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response?.status === 401) {
          logout();
        }
        return Promise.reject(error);
      }
    );

    return () => {
      api.interceptors.request.eject(reqInterceptor);
      api.interceptors.response.eject(resInterceptor);
    };
  }, [token]);

  const login = (newToken: string, newUser: UserPayload) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ token, user, login, logout, isLoading }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be mounted inside an AuthProvider element');
  return context;
};

```

---

### 2. Guarded Route Layout Pattern (`/client/src/components/ProtectedRoute.tsx`)

**Reasoning:** Implements an internal layout gate that blocks unauthenticated personnel or mismatched roles on the client side, redirecting traffic cleanly to the central `/login` view.

```typescript
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface ProtectedRouteProps {
  allowedRole: 'ADMIN' | 'OPERATOR' | 'VENDOR';
}

export function ProtectedRoute({ allowedRole }: ProtectedRouteProps) {
  const { token, user, isLoading } = useAuth();

  if (isLoading) return <div className="loader" />;
  if (!token || !user) return <Navigate to="/login" replace />;
  if (user.role !== allowedRole) return <Navigate to="/login" replace />;

  return <Outlet />;
}

```

---

### 3. Sensory-Enhanced Universal Scanner Component (`/client/src/components/Scanner.tsx`)

**Reasoning:** Initializes a video viewfinder through `html5-qrcode` while simultaneously capturing keydown sequences from physical USB wedge hardware scanners. It triggers real-world haptic vibrations and audio beeps to confirm successful code capture instantly.

```typescript
import { useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

interface ScannerProps {
  onScan: (uuid: string) => void;
  onClose?: () => void;
}

export function Scanner({ onScan, onClose }: ScannerProps) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const elementId = 'qr-viewfinder-element';
  const inputBufferRef = useRef<string>('');

  const triggerSensoryFeedback = () => {
    if (navigator.vibrate) navigator.vibrate(80);
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, audioCtx.currentTime); // High pitched beep
      osc.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.1);
    } catch (e) {
      console.warn('Audio feedback failed to play');
    }
  };

  const extractUuid = (input: string): string | null => {
    const match = input.match(/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})/i);
    return match ? match[1] : null;
  };

  useEffect(() => {
    // 1. Initialize Camera Streams
    scannerRef.current = new Html5Qrcode(elementId);
    scannerRef.current.start(
      { facingMode: 'environment' },
      { fps: 15, qrbox: { width: 260, height: 260 } },
      (text) => {
        const uuid = extractUuid(text);
        if (uuid) {
          triggerSensoryFeedback();
          scannerRef.current?.stop().then(() => onScan(uuid));
        }
      },
      () => {} // Quietly ignore frame parse errors
    ).catch(() => console.error('Failed to bind camera access permissions'));

    // 2. Add Listener for Physical USB Hardware Scanners
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        const uuid = extractUuid(inputBufferRef.current);
        if (uuid) {
          triggerSensoryFeedback();
          scannerRef.current?.stop().then(() => onScan(uuid));
        }
        inputBufferRef.current = '';
      } else {
        if (e.key.length === 1) inputBufferRef.current += e.key;
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (scannerRef.current && scannerRef.current.isScanning) {
        scannerRef.current.stop().catch(console.error);
      }
    };
  }, [onScan]);

  return (
    <div className="scanner-overlay">
      <div className="scanner-container">
        <div id={elementId} style={{ width: '100%', height: '100%' }} />
        <button className="btn btn-danger" onClick={onClose} style={{ marginTop: '1rem' }}>
          Deactivate Viewfinder
        </button>
      </div>
    </div>
  );
}

```

---

### 4. Outdoor High-Contrast Styling System (`/client/src/staff.css`)

**Reasoning:** Overrides the styling with large touch-targets, distinct outlines, and stark background pairings optimized for outdoor terminals being viewed in direct, harsh sunlight.

```css
.staff-wrapper {
  background-color: #000000;
  color: #ffffff;
  padding: 1.5rem;
  min-height: 100vh;
  box-sizing: border-box;
}

.staff-header {
  border-bottom: 4px solid #ffffff;
  padding-bottom: 1rem;
  margin-bottom: 2rem;
}

.touch-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.5rem;
  margin: 1.5rem 0;
}

.btn-large {
  padding: 2rem;
  font-size: 1.75rem;
  font-weight: 900;
  border: 4px solid #ffffff;
  background-color: #111111;
  color: #ffffff;
  border-radius: 16px;
  text-transform: uppercase;
}

.btn-large:active {
  background-color: #ffffff;
  color: #000000;
}

.tally-display {
  font-size: 3.5rem;
  font-weight: 900;
  text-align: center;
  background-color: #111111;
  border: 4px solid #ffffff;
  padding: 1.5rem;
  margin: 1.5rem 0;
}

.fullscreen-result {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  z-index: 9999;
  padding: 2rem;
}

.result-success { background-color: #00875a; color: #ffffff; }
.result-failure { background-color: #de350b; color: #ffffff; }

.numpad-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 1rem;
  margin: 1.5rem 0;
}

```

---

### 5. Operator Return Terminal View (`/client/src/components/OperatorTerminal.tsx`)

**Reasoning:** Orchestrates the wristband return process for operators. It maintains local counts across item configurations and dispatches item logs cleanly to the backend within a simple workflow loop.

```typescript
import { useState } from 'react';
import { Scanner } from './Scanner';
import { api } from '../context/AuthContext';
import '../staff.css';

type ScreenState = 'SCANNING' | 'COUNTER' | 'SUCCESS';

export function OperatorTerminal() {
  const [screen, setScreen] = useState<ScreenState>('SCANNING');
  const [activeUuid, setActiveUuid] = useState<string | null>(null);
  const [cupCount, setCupCount] = useState<number>(0);
  const [canCount, setCanCount] = useState<number>(0);

  const handleScanSuccess = (uuid: string) => {
    setActiveUuid(uuid);
    setCupCount(0);
    setCanCount(0);
    setScreen('COUNTER');
  };

  const handleConfirmReturn = async () => {
    if (!activeUuid) return;
    try {
      if (cupCount > 0) {
        await api.post(`/codes/${activeUuid}/credit`, { itemCount: cupCount, itemType: 'CUP' });
      }
      if (canCount > 0) {
        await api.post(`/codes/${activeUuid}/credit`, { itemCount: canCount, itemType: 'CAN' });
      }
      setScreen('SUCCESS');
      setTimeout(() => setScreen('SCANNING'), 2000);
    } catch (err) {
      alert('Failed to transmit return logging payload');
      setScreen('SCANNING');
    }
  };

  return (
    <div className="staff-wrapper">
      {screen === 'SCANNING' && (
        <div>
          <div className="staff-header"><h1>Operator Return Point</h1></div>
          <Scanner onScan={handleScanSuccess} />
        </div>
      )}

      {screen === 'COUNTER' && (
        <div>
          <div className="staff-header"><h2>Wristband: {activeUuid?.slice(0,8)}</h2></div>
          
          <div style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>Cups Matrix</div>
          <div className="touch-grid">
            <button className="btn-large" onClick={() => setCupCount(p => p + 1)}>+1 Cup</button>
            <button className="btn-large" onClick={() => setCupCount(p => p + 5)}>+5 Cups</button>
          </div>

          <div style={{ fontSize: '1.5rem', fontWeight: 'bold', marginTop: '2rem' }}>Cans Matrix</div>
          <div className="touch-grid">
            <button className="btn-large" onClick={() => setCanCount(p => p + 1)}>+1 Can</button>
            <button className="btn-large" onClick={() => setCanCount(p => p - 1)} disabled={canCount===0}>-1 Can</button>
          </div>

          <div className="tally-display">
            {cupCount} Cups | {canCount} Cans
          </div>

          <button className="btn-large" style={{ width: '100%', background: '#fff', color: '#000' }} onClick={handleConfirmReturn} disabled={cupCount===0 && canCount===0}>
            Confirm Return
          </button>
        </div>
      )}

      {screen === 'SUCCESS' && (
        <div className="fullscreen-result result-success">
          <h1 style={{ fontSize: '4rem', margin: 0 }}>✓</h1>
          <h2 style={{ fontSize: '2.5rem' }}>Credit Confirmed</h2>
        </div>
      )}
    </div>
  );
}

```

---

### 6. Vendor Checkout Touch Layout Component (`/client/src/components/VendorTerminal.tsx`)

**Reasoning:** Implements a point-of-sale interface for event vendors. It accepts raw cash configurations through a custom numpad layout, then verifies structural accounting balances instantly via a dedicated scanning interface.

```typescript
import { useState } from 'react';
import { Scanner } from './Scanner';
import { api } from '../context/AuthContext';
import '../staff.css';

type ScreenState = 'AMOUNT' | 'SCANNING' | 'SUCCESS' | 'FAIL';

export function VendorTerminal() {
  const [screen, setScreen] = useState<ScreenState>('AMOUNT');
  const [displayAmount, setDisplayAmount] = useState<string>('');
  const [breakdown, setBreakdown] = useState<any>(null);
  const [errorMessage, setErrorMessage] = useState<string>('');

  const handleNumpadInput = (val: string) => {
    if (val === '.' && displayAmount.includes('.')) return;
    setDisplayAmount(p => p + val);
  };

  const handleClear = () => setDisplayAmount('');

  const handleScanPayout = async (uuid: string) => {
    const targetValue = parseFloat(displayAmount);
    try {
      const { data } = await api.post(`/codes/${uuid}/debit`, { amount: targetValue });
      setBreakdown(data.breakdown);
      setScreen('SUCCESS');
    } catch (err: any) {
      setErrorMessage(err.response?.data?.error || 'TRANSACTION_REJECTED');
      setScreen('FAIL');
    }
  };

  return (
    <div className="staff-wrapper">
      {screen === 'AMOUNT' && (
        <div>
          <div className="staff-header"><h1>Vendor POS Terminal</h1></div>
          <div className="tally-display" style={{ fontSize: '4rem' }}>
            €{displayAmount || '0.00'}
          </div>
          <div className="numpad-grid">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '.'].map(k => (
              <button key={k} className="btn-large" onClick={() => handleNumpadInput(k)}>{k}</button>
            ))}
            <button className="btn-large" style={{ borderColor: 'var(--accent-danger)' }} onClick={handleClear}>C</button>
          </div>
          <button className="btn-large" style={{ width: '100%', background: '#fff', color: '#000' }} onClick={() => setScreen('SCANNING')} disabled={!displayAmount || parseFloat(displayAmount) <= 0}>
            Scan to Pay
          </button>
        </div>
      )}

      {screen === 'SCANNING' && (
        <Scanner onScan={handleScanPayout} onClose={() => setScreen('AMOUNT')} />
      )}

      {screen === 'SUCCESS' && (
        <div className="fullscreen-result result-success">
          <h1 style={{ fontSize: '4rem', margin: 0 }}>✓</h1>
          <h2 style={{ fontSize: '2rem' }}>Payment Authorized</h2>
          {breakdown && (
            <div style={{ fontSize: '1.25rem', textAlign: 'center', marginTop: '1rem' }}>
              <div>Pfand Extracted: €{parseFloat(breakdown.pfandDeducted).toFixed(2)}</div>
              <div>Cash Extracted: €{parseFloat(breakdown.cashDeducted).toFixed(2)}</div>
            </div>
          )}
          <button className="btn-large" style={{ marginTop: '2rem', background: '#000' }} onClick={() => setScreen('AMOUNT')}>Next Transaction</button>
        </div>
      )}

      {screen === 'FAIL' && (
        <div className="fullscreen-result result-failure">
          <h1 style={{ fontSize: '4rem', margin: 0 }}>✕</h1>
          <h2 style={{ fontSize: '2rem' }}>Transaction Declined</h2>
          <p style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{errorMessage}</p>
          <button className="btn-large" style={{ marginTop: '2rem', background: '#fff', color: '#000' }} onClick={() => setScreen('AMOUNT')}>Return</button>
        </div>
      )}
    </div>
  );
}

```