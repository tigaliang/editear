import type { Metadata } from "next"
import { RootDocument, rootMetadata } from "../../components/root-document"

export const metadata: Metadata = {
  ...rootMetadata,
  title: "EditEar — Workspace",
  robots: { index: false, follow: false },
}
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return <RootDocument lang="en">{children}</RootDocument>
}
