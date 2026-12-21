"use client"
import Link from "next/link"
import { Globe2 } from "lucide-react"
import { createElement, useEffect, useState } from "react"
import { languages, type Messages } from "../lib/locale"
import type { Language, Locale } from "../lib/types"

export function Brand({ showEnvironment = true }: { showEnvironment?: boolean }) {
  const brand = (
    <Link href="/" className="brand" aria-label="EditEar">
      <img className="brand-mark" src="/editear-mark.svg" alt="" width={32} height={32} />
      <span>EditEar</span>
    </Link>
  )
  if (!showEnvironment || process.env.NEXT_PUBLIC_APP_ENV !== "staging") return brand

  return (
    <div className="brand-group">
      {brand}
      <span className="badge environment-badge">Staging</span>
    </div>
  )
}

export function LanguageFlag({ language }: { language: Language }) {
  return language === "auto" ? (
    <Globe2 className="language-flag" size={18} aria-hidden="true" />
  ) : (
    <img className="language-flag" src={`/flags/${language}.png`} alt="" width={18} height={18} />
  )
}

export function LanguageSelect<T extends Language>({
  value,
  onChange,
  label,
  autoLabel,
  disabled,
}: {
  value: T
  onChange: (language: T) => void
  label: string
  autoLabel?: string
  disabled?: boolean
}) {
  const [rich, setRich] = useState(false)
  useEffect(() => {
    setRich(CSS.supports("appearance", "base-select"))
  }, [])
  const options = Object.entries(languages) as [Language, string][]
  if (autoLabel) options.unshift(["auto", autoLabel])
  return (
    <span className={`language-picker ${rich ? "rich-picker" : "native-picker"}`}>
      <span className="selected-flag">
        <LanguageFlag language={value} />
      </span>
      <select
        className="locale-select"
        aria-label={label}
        name={autoLabel ? "contentLanguage" : "locale"}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {rich && <button type="button">{createElement("selectedcontent")}</button>}
        {options.map(([language, name]) => (
          <option value={language} key={language}>
            {rich && <LanguageFlag language={language} />}
            {name}
          </option>
        ))}
      </select>
    </span>
  )
}

export function LocaleSelect({
  locale,
  onChange,
  label,
  disabled,
}: {
  locale: Locale
  onChange: (locale: Locale) => void
  label: string
  disabled?: boolean
}) {
  return <LanguageSelect value={locale} onChange={onChange} label={label} disabled={disabled} />
}

export function ErrorMessage({ error, m }: { error: string | null; m: Messages }) {
  return error ? (
    <p className="error" role="alert">
      {m[error as keyof Messages] ?? m.request_failed}
    </p>
  ) : null
}
