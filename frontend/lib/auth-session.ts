"use client"
import { useEffect, useState } from "react"
import { onAuthStateChanged, type User } from "firebase/auth"
import { auth, authRequired, configured } from "./api"

export function useAuthSession() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(!authRequired || !configured)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!authRequired || !configured) return
    try {
      return onAuthStateChanged(
        auth(),
        (nextUser) => {
          setUser(nextUser)
          setReady(true)
        },
        () => {
          setError("request_failed")
          setReady(true)
        },
      )
    } catch {
      setError("auth_unconfigured")
      setReady(true)
    }
  }, [])
  return { user, ready, error }
}
