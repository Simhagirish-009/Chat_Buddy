import { Spinner } from 'react-bootstrap'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/appContext'

export default function PrivateRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()

  if (loading) {
    return (
      <div className="d-flex align-items-center justify-content-center vh-100">
        <Spinner animation="border" />
      </div>
    )
  }

  return isAuthenticated ? children : <Navigate to="/login" replace />
}
