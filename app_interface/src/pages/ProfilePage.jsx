import { useState } from 'react'
import { Alert, Button, ButtonGroup, Card, Col, Container, Form, Row } from 'react-bootstrap'
import { Link, useNavigate } from 'react-router-dom'
import AvatarCircle from '../components/AvatarCircle'
import { getInitials, useAuth, useTheme } from '../context/appContext'

export default function ProfilePage() {
  const { user, updateProfile, logout } = useAuth()
  const { theme, setTheme } = useTheme()
  const navigate = useNavigate()

  const [displayName, setDisplayName] = useState(user?.display_name || '')
  const [email, setEmail] = useState(user?.email || '')
  const [phone, setPhone] = useState(user?.phone_number || '')
  const [statusMsg, setStatusMsg] = useState('')

  const handleSave = async (e) => {
    e.preventDefault()
    setStatusMsg('')
    try {
      await updateProfile({
        display_name: displayName.trim(),
        email: email.trim(),
        phone_number: phone.trim(),
      })
      setStatusMsg('Profile saved.')
    } catch {
      setStatusMsg('Failed to update profile.')
    }
  }

  return (
    <Container className="py-4">
      <Row className="justify-content-center">
        <Col md={8} lg={6}>
          <div className="d-flex justify-content-between align-items-center mb-3">
            <Link to="/chats" className="btn btn-outline-secondary btn-sm">
              <i className="bi bi-arrow-left me-1" />
              Back to Chats
            </Link>
            <Button
              variant="outline-danger"
              size="sm"
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              Sign Out
            </Button>
          </div>

          <Card className="shadow-sm rounded-4 p-3">
            <Card.Body>
              <div className="d-flex align-items-center gap-3 mb-4">
                <AvatarCircle
                  initials={getInitials(displayName || user?.username || 'GS')}
                  size={58}
                />
                <div>
                  <h1 className="h5 fw-bold mb-0">{displayName || user?.username}</h1>
                  <small className="text-body-secondary">@{user?.username}</small>
                </div>
              </div>

              {statusMsg && <Alert variant="info" className="py-2 small">{statusMsg}</Alert>}

              <Form onSubmit={handleSave} className="mb-4">
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Display Name</Form.Label>
                  <Form.Control
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </Form.Group>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Email</Form.Label>
                  <Form.Control
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </Form.Group>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold">Phone</Form.Label>
                  <Form.Control
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </Form.Group>
                <Button
                  type="submit"
                  style={{
                    backgroundColor: 'var(--cb-primary)',
                    borderColor: 'var(--cb-primary)',
                  }}
                >
                  Save Changes
                </Button>
              </Form>

              <hr />
              <div className="d-flex align-items-center justify-content-between">
                <span className="fw-semibold small">Theme</span>
                <ButtonGroup size="sm">
                  <Button
                    variant={theme === 'light' ? 'primary' : 'outline-secondary'}
                    onClick={() => setTheme('light')}
                  >
                    <i className="bi bi-sun-fill me-1" />
                    Light
                  </Button>
                  <Button
                    variant={theme === 'dark' ? 'primary' : 'outline-secondary'}
                    onClick={() => setTheme('dark')}
                  >
                    <i className="bi bi-moon-stars-fill me-1" />
                    Dark
                  </Button>
                </ButtonGroup>
              </div>
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  )
}
