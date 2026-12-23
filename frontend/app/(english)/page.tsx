import { HomeResources } from "../../components/home-resources"
import { HomeSchema } from "../../components/public-schema"
import { MarketingHome } from "../../components/marketing-home"
import { publicMetadata } from "../../lib/public-pages"

export const metadata = publicMetadata("en", "home")
export default function Home() {
  return (
    <MarketingHome locale="en">
      <HomeSchema locale="en" />
      <HomeResources locale="en" />
    </MarketingHome>
  )
}
