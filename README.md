![DeepGuard Banner](DeepGuard_Banner.png)

# DeepGuard

**DeepGuard** is a simple, privacy-friendly Google Chrome extension that helps you check if **images**, **videos**, or **text** on websites were made by AI or by a real person.

Everything runs right inside your browser—nothing you check is ever uploaded or shared anywhere.

---

## How to Install

1. Download or clone this project folder to your computer.
2. Open Google Chrome and type `chrome://extensions` in the address bar.
3. Turn on **Developer mode** (top-right corner).
4. Click **Load unpacked** (top-left corner).
5. Choose this project folder.
6. Pin **DeepGuard** to your Chrome toolbar so it is easy to find.

---

## How to Use

### 1. Check an Image or Video
1. Visit any website with photos or videos.
2. Move your mouse over an image or video.
3. A small blue **ⓘ** button will appear in the top-right corner.
4. Click the **ⓘ** button to scan it.
5. A small card will show the result (**Likely AI-generated**, **Likely real**, or **Inconclusive**) along with a confidence score.

### 2. Check Text
- **On a webpage:** Highlight the text you want to check (at least a short paragraph), right-click, and choose **"Analyze selected text with DeepGuard"**.
- **From the toolbar:** Click the **DeepGuard** icon in Chrome, paste your text into the box, and click **Analyze Text**.

### 3. View Your History
- Click the **DeepGuard** icon in your toolbar and click **Open Full Dashboard** to see your past scans, filter results, export them as a file (`CSV` or `JSON`), or clear your history anytime.

---

## Good to Know

- **Your privacy is safe:** All checks happen on your own device.
- **Results are a guide:** AI detection is not 100% guaranteed, so treat the result as a helpful clue rather than final proof.
- **Some images cannot be scanned:** A few websites block extensions from reading their images for security reasons; when that happens, DeepGuard will tell you instead of guessing.
