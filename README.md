# Encrypted Art

**[Open the live website](https://wish-nu.github.io/encrypted-art/)**

Turns a picture into a gray silhouette made of 0s and 1s, where those digits are your encrypted message. You lock it with your friend's public key, and only their private key opens it.

![A hot-air balloon as a gray silhouette of 0s and 1s](screenshots/art.png)

It is one web page that runs entirely in the browser. Nothing is uploaded: the downloaded page tells the browser to block all network requests.

**This is a learning project and has not been independently reviewed. For real secrets, use Signal.**

## Use it

Open [the website](https://wish-nu.github.io/encrypted-art/), or download `dist/encrypted-art.html` and open it in a current browser. The file works offline.

Chat apps and file previews often block the code in a page. You then see a notice instead of the app: save the file and open it in Chrome or another browser. On an iPhone or iPad, use [the website](https://wish-nu.github.io/encrypted-art/) instead of the file.

1. **Your friend makes keys** under My keys, saves the private key in a password manager and sends you the public key.
2. **You check the key:** call your friend and compare the eight words the app shows. This proves nobody swapped the key on the way.
3. **You lock a message:** choose a picture, type the message, paste the public key and download the picture.
4. **You send the picture** in any app, as a document or file when you can.
5. **Your friend opens it** with their private key.

A link to a hosted copy can end in `#keys`, `#lock` or `#open` to go straight to that tab.

![Locking a message](screenshots/lock.png)

## The website version

`npm run build` also makes `site/`, the same app as a small website. It is only plain files, so there is no server program and no database. Open `site/index.html` in a browser, or run `npm start` and open http://localhost:8080 to see it as a website. That address works only on your own computer.

![The website version](screenshots/website.png)

- **Nothing you type leaves the browser.** The page's own rules block it from sending data, and a test checks that locking and opening a message makes no network request.
- **Nothing is saved.** Closing or reloading the page forgets the keys and messages.
- **A website asks for more trust than a file.** Its host can see who visits, and whoever controls it could change the code. The page links to the one-file app, which stays the same once downloaded.

The live website is served by GitHub Pages from the `gh-pages` branch, which holds only the built `site/` files. To update it, build and push the new files there. To host your own copy, upload everything in `site/` to a static host that uses HTTPS. Copy buttons do not work without HTTPS, except on your own computer.

## How it works

| Step | Tool | Why |
| --- | --- | --- |
| Lock for one person | X25519 key agreement with a new one-time key | Anyone can lock with the public key. Only the private key can open. |
| Message to ciphertext | XSalsa20-Poly1305 | Encrypts the message and detects any change to it. |
| Ciphertext to digits | Reed-Solomon repair data | Fixes digits that get blurred on the way. This is not security. |
| Picture to silhouette | Two grays | Colour and detail are thrown away, so they are not in the finished file. |
| Digits to picture | 100, 140 or 200 digits across | Each digit is light or dark gray, following the silhouette. |

The first two steps are a standard libsodium [sealed box](https://doc.libsodium.org/public-key_cryptography/sealed_boxes). The cryptography comes from [libsodium](https://doc.libsodium.org/) and the repair data from [ZXing](https://github.com/zxing-js/library). Each picture uses a new one-time key, so locking the same message twice gives different digits. Short messages are padded, so the picture does not reveal their length.

The reader finds the corner squares, works out the grid and compares each cell with the shape of a 0 and a 1. It needs three of the four corners.

## How small can the picture get?

Tested by shrinking square pictures and saving them as JPEGs at quality 50 and 80. Every test copy opened at these widths. Smaller ones were not tried:

| Detail | Room in a square picture | Width |
| --- | --- | --- |
| Low | 425 characters | 420 pixels |
| Medium | 885 characters | 560 pixels |
| High | 1,850 characters | 800 pixels |

Characters here means plain English letters. Emoji and accented letters use more room.

These are simulations. Real chat apps have not been tested.

## What it does not protect

- **A swapped key.** If someone replaces your friend's public key with their own, they can read the message. Compare the eight words.
- **A lost or stolen private key.** If it is lost, the messages are gone. If it is stolen, every picture locked for it can be opened, including old ones.
- **Who wrote it.** Anyone with the public key can lock a message.
- **The fact that you sent something.** A picture full of digits looks like a hidden message, and the outline of your picture stays visible.
- **Your devices.** Someone who controls your phone or computer can read the message there.
- **Future quantum computers.** X25519 is not designed to resist them.

The silhouette finder is simple. It works best when the subject stands out from a plain background. For busy photos, try Dark areas or Light areas.

The reader cannot open pictures that are rotated, photographed at an angle, or cropped so that two corner squares are missing.

## Work on it

Needs Node 22.

```
npm install
npm run build
npm test
```

The page tests use Chrome or Chromium. If they find neither, run `npx playwright install chromium`.

| File | What it does |
| --- | --- |
| `src/lock.js` | Keys, encryption and decryption |
| `src/silhouette.js` | Finding the forms in a picture |
| `src/repair.js` | Repair data |
| `src/picture.js` | Drawing and reading the digits |
| `src/app.js` | The page itself |
| `build.js` | Makes the one-file app and the website |
| `serve.js` | Shows the website on your own computer |

## Credits

Inspired by [ansize](https://github.com/jhchen/ansize) by Jason Chen, which draws pictures with random 0s and 1s. No ansize code is used. The typeface is Familjen Grotesk. Library licences are included at the end of the built page.
