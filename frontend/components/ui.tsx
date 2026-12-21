import { LoaderCircle } from "lucide-react"
import type { ButtonHTMLAttributes, ReactNode } from "react"

export function Spinner() {
  return <LoaderCircle className="spinner" size={16} aria-hidden="true" />
}

export function LoadingStatus({
  children,
  className = "",
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <span className={`loading-status ${className}`} role="status">
      <Spinner />
      {children}
    </span>
  )
}

export function ActionButton({
  loading = false,
  disabled,
  icon,
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean; icon?: ReactNode }) {
  return (
    <button {...props} type={type} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading ? <Spinner /> : icon}
      {children}
    </button>
  )
}
