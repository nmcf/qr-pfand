import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import CustomerPortal from './components/CustomerPortal';
import MockCheckout from './components/MockCheckout';
import StaffLogin from './components/StaffLogin';
import OperatorTerminal from './components/OperatorTerminal';
import VendorTerminal from './components/VendorTerminal';
import AdminPanel from './components/AdminPanel';
import ErrorBoundary from './components/ErrorBoundary';
import './staff.css';

const queryClient = new QueryClient();

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <Routes>
            <Route path="/w/:uuid" element={<CustomerPortal />} />
            <Route path="/payment/mock-checkout" element={<MockCheckout />} />
            <Route path="/staff/login" element={<StaffLogin />} />
            <Route
              path="/staff/operator"
              element={
                <ProtectedRoute allowedRoles={['OPERATOR', 'ADMIN']}>
                  <OperatorTerminal />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff/vendor"
              element={
                <ProtectedRoute allowedRoles={['VENDOR', 'ADMIN']}>
                  <VendorTerminal />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff/admin"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <AdminPanel />
                </ProtectedRoute>
              }
            />
          </Routes>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
