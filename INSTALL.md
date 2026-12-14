# Installing Insta

Download files from the [latest release](../../releases/latest).

## Android

1. On your phone, open the latest release and download **Insta.apk**.
2. Tap the downloaded file. If asked, allow your browser to "install unknown apps".
3. Open Insta and log in with your Instagram account.

Updates: download the new Insta.apk and install it over the old one. You stay logged in.

## iPhone (free, no Mac)

### Why only 7 days?

Every iPhone app has to carry a signature from Apple. App Store apps and apps signed with a **paid** developer account ($99/year) get one that lasts a year. Apps signed with a **free** Apple ID get one that lasts **7 days**, and only 3 such apps can be installed at once. This is Apple's rule, built into iOS. No app can sign itself, so Insta can't renew its own signature from the inside.

What can renew it **on the phone, without a computer**, is **SideStore**. It's a free app that signs apps with your Apple ID right on the iPhone. You set it up once with a computer. After that it re-signs Insta over Wi-Fi, and you can automate that with the Shortcuts app.

Insta helps from its side:
- It reads its own expiry date and sends a reminder **2 days** and **1 day** before it runs out.
- If you open it with less than 2 days left, it offers a **"SideStore öffnen"** button that jumps straight to SideStore.
- Each build publishes a **SideStore source**, so new versions install on the phone too, without the PC.

### One-time setup with a computer (about 20 minutes)

You need a Windows PC (Mac or Linux also work) and a USB cable **this one time**.

1. On the iPhone, install **LocalDevVPN** from the App Store. It's free and only connects the iPhone to itself; nothing leaves the phone.
2. On the PC, install **iTunes** from apple.com (not the Microsoft Store version), then download **[iloader](https://github.com/nab138/iloader/releases)**.
3. Connect the iPhone by cable, unlock it and tap **Trust**.
4. Open iloader, sign in with your Apple ID and install **SideStore**. iloader also puts the **pairing file** on the phone. That file is what lets SideStore work later without the computer.
5. On the iPhone:
   - **Settings > Privacy & Security > Developer Mode**: turn on and restart.
   - **Settings > General > VPN & Device Management**: tap your Apple ID and **Trust**.
6. Open LocalDevVPN and tap **Connect**. Then open SideStore and sign in with the **same Apple ID**.
7. Remove the Sideloadly copy of Insta first, so it doesn't use one of your 3 app slots. Your Instagram login will need to be entered again once.
8. In SideStore, go to **Sources > +** and add:
   `https://github.com/ftemori/insta/releases/latest/download/insta-source.json`
   Then install **Insta** from that source. (Or download Insta.ipa on the phone and tap **+** in My Apps.)

From now on the PC is no longer needed.

### Refreshing without the computer

**Manually (30 seconds, once a week):** open LocalDevVPN and tap Connect, open SideStore, then tap **Refresh All**. Insta reminds you before it's due.

**Automatically (recommended):** make SideStore refresh every night.
1. Open **Shortcuts** and make a new shortcut called "Refresh Insta" with these actions:
   - **LocalDevVPN > Connect** (if the action is listed; otherwise leave LocalDevVPN switched on)
   - **SideStore > Refresh All Apps**, with **Show When Run** turned off
2. Run it once by hand and allow anything it asks.
3. Under **Automation > New Automation > Time of Day**, pick a time like 3:00, **Daily**, **Run Immediately**, and choose the shortcut.

The phone needs Wi-Fi and to be on at that time. If a night is missed, the next one catches up, because the signature lasts 7 days.

### When you'd need a computer again

- After a big iOS update or an "Erase All Content and Settings", the pairing file can stop working. Then repeat step 4 with iloader once.
- If Insta does run out, it simply won't open until it's refreshed. Your data and login stay.

### The one way to skip all of this

A paid Apple Developer account ($99/year) signs apps for a full year. That's the only official way past 7 days.

### Updates

New builds appear in SideStore under the Insta source. Tap **Update**. No PC needed.

## Try it in a browser first (optional)

`insta.user.js` in the release is the same hiding script as a userscript:

- **iPhone Safari**: install the free **Userscripts** app from the App Store, enable it in Safari extensions, and add the file.
- **Desktop / Android Firefox**: install the Violentmonkey add-on and open the file.

Then visit instagram.com.
