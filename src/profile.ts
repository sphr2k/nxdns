const escapeXml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** An Apple profile that makes this resolver the DNS server of the whole device. */
export function createProfile(url: URL, device: string, key: string): string {
  const uuid = () => crypto.randomUUID().toUpperCase();
  // A new profile with the same identifiers replaces the old one.
  const host = url.hostname.split(".").reverse().join(".");
  const strings = (values: Record<string, string>) =>
    Object.entries(values)
      .map(([name, value]) => `<key>${name}</key><string>${escapeXml(value)}</string>`)
      .join("\n");
  // System: macOS 26.1 and later refuse DNS settings in a user profile. iOS ignores it.
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${strings({
  PayloadType: "Configuration",
  PayloadDisplayName: `nxdns (${device})`,
  PayloadIdentifier: `${host}.profile.${device}`,
  PayloadUUID: uuid(),
  PayloadScope: "System",
})}
<key>PayloadVersion</key><integer>1</integer>
<key>PayloadRemovalDisallowed</key><false/>
<key>PayloadContent</key>
<array>
<dict>
${strings({
  PayloadType: "com.apple.dnsSettings.managed",
  PayloadDisplayName: "nxdns",
  PayloadIdentifier: `${host}.dns.${device}`,
  PayloadUUID: uuid(),
})}
<key>PayloadVersion</key><integer>1</integer>
<key>DNSSettings</key>
<dict>
${strings({ DNSProtocol: "HTTPS", ServerURL: `${url.origin}/dns-query/${key}` })}
</dict>
</dict>
</array>
</dict>
</plist>
`;
}
