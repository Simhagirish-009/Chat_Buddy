import { useState } from 'react'
import { Alert, Button, Card, Col, Container, Form, Row } from 'react-bootstrap'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth, useTheme } from '../context/appContext'

export default function LoginPage() {
  const { login, loginDemo } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(identifier, password)
      navigate('/chats')
    } catch (err) {
      setError(
        err.response?.data?.detail ||
          'Sign in failed. Check your credentials or use Demo Mode.'
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="cb-auth-wrapper position-relative">
      <Button
        variant="outline-secondary"
        size="sm"
        onClick={toggleTheme}
        className="position-absolute top-0 end-0 m-3 rounded-pill px-3"
      >
        <i className={`bi ${theme === 'light' ? 'bi-moon-stars-fill' : 'bi-sun-fill'} me-1`} />
        {theme === 'light' ? 'Dark' : 'Light'}
      </Button>

      <Container>
        <Row className="justify-content-center">
          <Col md={6} lg={4}>
            <Card className="shadow-sm rounded-4 p-3">
              <Card.Body>
                <h1 className="h4 fw-bold text-center mb-1">Chat Buddy</h1>
                <p className="text-body-secondary text-center small mb-4">
                  Sign in to continue
                </p>

                {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}

                <Form onSubmit={handleSubmit}>
                  <Form.Group className="mb-3">
                    <Form.Label className="small fw-semibold">
                      Username, Email, or Phone
                    </Form.Label>
                    <Form.Control
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                    />
                  </Form.Group>

                  <Form.Group className="mb-4">
                    <Form.Label className="small fw-semibold">Password</Form.Label>
                    <Form.Control
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </Form.Group>

                  <div className="d-grid gap-2">
                    <Button
                      type="submit"
                      disabled={submitting}
                      style={{
                        backgroundColor: 'var(--cb-primary)',
                        borderColor: 'var(--cb-primary)',
                      }}
                    >
                      {submitting ? 'Signing in...' : 'Sign In'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline-secondary"
                      onClick={() => {
                        loginDemo()
                        navigate('/chats')
                      }}
                    >
                      Try Demo Mode
                    </Button>
                  </div>
                </Form>

                <p className="text-center small text-body-secondary mt-3 mb-0">
                  No account? <Link to="/register">Register</Link>
                </p>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </div>
  )
}
