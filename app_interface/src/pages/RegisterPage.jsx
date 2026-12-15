import { useState } from 'react'
import { Alert, Button, Card, Col, Container, Form, Row } from 'react-bootstrap'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth, useTheme } from '../context/appContext'

export default function RegisterPage() {
  const { register } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [form, setForm] = useState({
    username: '',
    display_name: '',
    email: '',
    phone_number: '',
    password: '',
    password2: '',
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const setField = (key) => (e) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password !== form.password2) {
      setError('Passwords do not match.')
      return
    }
    if (!form.email.trim() && !form.phone_number.trim()) {
      setError('Provide an email or a phone number.')
      return
    }

    setSubmitting(true)
    try {
      await register(form)
      navigate('/chats')
    } catch (err) {
      const data = err.response?.data
      const msg = data && typeof data === 'object' ? Object.values(data).flat()[0] : null
      setError(String(msg || 'Registration failed.'))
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
          <Col md={7} lg={5}>
            <Card className="shadow-sm rounded-4 p-3">
              <Card.Body>
                <h1 className="h4 fw-bold text-center mb-1">Create Account</h1>
                <p className="text-body-secondary text-center small mb-4">
                  Join Chat Buddy
                </p>

                {error && <Alert variant="danger" className="py-2 small">{error}</Alert>}

                <Form onSubmit={handleSubmit}>
                  <Row className="g-3">
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Username *</Form.Label>
                      <Form.Control value={form.username} onChange={setField('username')} required />
                    </Col>
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Display Name</Form.Label>
                      <Form.Control value={form.display_name} onChange={setField('display_name')} />
                    </Col>
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Email</Form.Label>
                      <Form.Control type="email" value={form.email} onChange={setField('email')} />
                    </Col>
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Phone</Form.Label>
                      <Form.Control value={form.phone_number} onChange={setField('phone_number')} />
                    </Col>
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Password *</Form.Label>
                      <Form.Control type="password" value={form.password} onChange={setField('password')} required />
                    </Col>
                    <Col sm={6}>
                      <Form.Label className="small fw-semibold">Confirm *</Form.Label>
                      <Form.Control type="password" value={form.password2} onChange={setField('password2')} required />
                    </Col>
                  </Row>

                  <div className="d-grid mt-4">
                    <Button
                      type="submit"
                      disabled={submitting}
                      style={{
                        backgroundColor: 'var(--cb-primary)',
                        borderColor: 'var(--cb-primary)',
                      }}
                    >
                      {submitting ? 'Creating...' : 'Register'}
                    </Button>
                  </div>
                </Form>

                <p className="text-center small text-body-secondary mt-3 mb-0">
                  Already have an account? <Link to="/login">Sign in</Link>
                </p>
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    </div>
  )
}
