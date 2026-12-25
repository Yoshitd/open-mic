# Open Mic

Dictation for the Mac, in English and Bulgarian. Say "Wake up", speak, pause, then say "End". The words are typed at your cursor.

Open Mic is a Claude artifact that you install as a Mac app. It is plain JavaScript and CSS, with no build step.

## What it does

- Starts by voice or with Option+Shift+D. Option+Shift+J saves a voice journal entry.
- Turns speech into text on your Mac, with whisper.cpp.
- Works while music is playing, and turns the sound down while you speak.
- Has a small window that stays on top of your other apps.
- Lets you change the words that start and end a recording.

## Install

You need a Mac with the Claude desktop app. You also need Homebrew, for whisper.cpp. Setup also downloads a speech model of 142 or 547 MB.

1. Download this repo with **Code > Download ZIP**.
2. In the Claude desktop app, attach the zip and ask:

   > Create an artifact from the files in this zip, exactly as they are, titled Open Mic. Declare the capabilities desktop, microphone and sample.

3. Open the artifact and click **Install App**.

## Before you install

- Open Mic asks for full access and the microphone, because it runs whisper.cpp and types into other apps.
- It listens only while one of its windows is open. The menu bar icon is crossed out when it is not listening.
- Sound stays on your Mac. The text goes to Claude only if you turn on "Tidy up with Claude".

## Look at it in a browser

In this folder, run:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. You see a preview with sample data. The Mac features work only in the installed app.

## Credits

- Fonts: Oswald, Onest and IBM Plex Mono, under the SIL Open Font License. See `ds/fonts/LICENSES.txt`.
- Look: the [Cutaway design system](https://github.com/Yoshitd/cutaway-design-system).
- Microphone picture: made with an AI image tool.
- Speech: [whisper.cpp](https://github.com/ggml-org/whisper.cpp). It is installed separately and is not part of this repo.

## Licence

MIT. See `LICENSE`. The fonts keep their own licence. See `ds/fonts/LICENSES.txt`.
