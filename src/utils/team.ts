export function getTeamUrl(team: { id: string; name: string }) {
  return `/teams/${team.id}/${encodeURIComponent(team.name.toLowerCase().replace(/\s+/g, '-'))}/overview`;
}
