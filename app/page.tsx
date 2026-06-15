import { TvExperience } from "@/components/tv-experience";
import { getPlaylist, getMatches } from "@/lib/playlist";

export const dynamic = "force-dynamic";

export default async function Home() {
  const channels = await getPlaylist();
  const matches = getMatches(channels);

  return <TvExperience channels={channels} matches={matches} />;
}
