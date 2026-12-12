export default function AvatarCircle({ initials = 'CB', color = '#4f86f7', size = 40 }) {
  return (
    <span
      className="cb-avatar"
      style={{
        width: size,
        height: size,
        backgroundColor: color,
        fontSize: Math.round(size * 0.36),
      }}
    >
      {initials}
    </span>
  )
}
