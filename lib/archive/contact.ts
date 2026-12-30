export function collaboration(email: string) {
  if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)) throw new Error("Invalid studio address");
  const subject = "Let’s collaborate";
  const message = "Hi Faris,\r\n\r\nI found your work through The Archive and would love to talk about a project.\r\n\r\nI’d love to share a little more about the idea.\r\n";
  return "mailto:" + email + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(message);
}
