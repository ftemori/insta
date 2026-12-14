"""Prints a SideStore/AltStore source for the latest Insta build.

Usage: sidestore-source.py OWNER/REPO TAG VERSION SIZE DATE
Adding this source in SideStore lets the iPhone download and install new Insta builds
by itself, with no computer.
"""
import json
import sys

repo, tag, version, size, date = sys.argv[1:6]
base = f"https://github.com/{repo}"
raw = f"https://raw.githubusercontent.com/{repo}/main"

source = {
    "name": "Insta",
    "identifier": "io.github.insta.focus.source",
    "subtitle": "Distraction-free Instagram",
    "website": base,
    "apps": [
        {
            "name": "Insta",
            "bundleIdentifier": "io.github.insta.focus",
            "developerName": repo.split("/")[0],
            "subtitle": "Instagram without Reels and Explore",
            "localizedDescription": "Following-only feed, no Reels tab, search without the Explore grid.",
            "iconURL": f"{raw}/assets/icon.png",
            "tintColor": "#E1306C",
            "versions": [
                {
                    "version": version,
                    "date": date,
                    "downloadURL": f"{base}/releases/download/{tag}/Insta.ipa",
                    "size": int(size),
                    "minOSVersion": "15.0",
                }
            ],
            "appPermissions": {
                "entitlements": [],
                "privacy": {
                    "NSCameraUsageDescription": "Insta needs the camera so you can take photos to post.",
                    "NSMicrophoneUsageDescription": "Insta needs the microphone to record videos.",
                    "NSPhotoLibraryUsageDescription": "Insta needs your photos so you can post them.",
                },
            },
        }
    ],
    "news": [],
}
print(json.dumps(source, indent=2))
