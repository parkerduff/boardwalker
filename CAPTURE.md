# Save to Boardwalker from an agent or phone

Send a link to a post and Boardwalker saves it to a board. An Instagram post becomes one tile holding all of its photos, with a link back to the post. Other pages save their main image. X does not allow reading posts by link, so save an X post [from the page open in Safari](#iphone-shortcut-for-x-posts).

Use Node 22 or 24 and run `npm ci` in the Boardwalker checkout. Choose one destination.

- **Personal Mac Mini** — Start `npm run personal`. Run the capture commands in another terminal on that Mac. They default to `http://127.0.0.1:3000`.
- **Hosted account** — Create a dedicated API key in Settings. Supply `BOARDWALKER_URL` (the HTTPS site origin) and `BOARDWALKER_API_KEY` through your client’s environment. Board lookup requires `boards:read` and saving requires `tiles:write`. A fixed board UUID skips lookup. Keep the key in your client’s secret settings.

## Try one save

From the checkout, run these with an existing board and your own image.

```sh
npm run --silent capture -- boards
npm run --silent capture -- save "Field notes" ./photo.jpg
```

Use a post, page or image link in place of the filename to save by link. Each save returns JSON with the board URL and tile URLs. Use a board UUID for a durable destination across renames. The command retries a dropped connection once without creating a second tile. If it still fails, check the board before running it again.

## Save a post by link over HTTP

Any client that can send an HTTPS request can save a post. This is the call behind the tools below.

```sh
curl https://YOUR-HOST/api/tiles \
  -H "Authorization: Bearer $BOARDWALKER_API_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"url": "https://www.instagram.com/p/POST-ID/", "board_id": "BOARD-UUID"}'
```

- `url` is the post, page or image link. Links copied from the Instagram app work as they are.
- `board_id` is the destination. Send `board_hint` with a board name instead to match by name. With neither, the tile goes to Unsorted.
- `multi` set to `false` saves only the first photo of a post. Set it to `true` to save up to 20 images from any other page.
- `image_urls` is an optional list of up to 20 photo links that your client found on the page. Boardwalker saves those as one tile and does not open `url`, which becomes the source link. Leave out `multi`.
- `Idempotency-Key` is optional. Repeat a request with the same key and body after a lost response to get the first tile back instead of a copy.

The response has the tile in `data[0]`, with `media_count` photos. `warnings` appears when some photos could not be saved. Errors have a readable `error.message`.

Boardwalker reads posts through Instagram’s public embeds, without your login. Private and deleted posts cannot be saved by link. Photos in a post are saved and its videos are skipped. A post with only video saves a still frame. Instagram can change or limit its embeds at any time.

## Connect an MCP client

Register this local stdio server in your agent’s MCP configuration, replacing the paths. Use the absolute Node path from `command -v node` if your desktop client has a different PATH.

```json
{
  "mcpServers": {
    "boardwalker": {
      "command": "node",
      "args": ["/absolute/path/to/boardwalker/scripts/capture.mjs", "mcp"],
      "env": {
        "BOARDWALKER_IMAGE_DIR": "/absolute/path/to/Boardwalker-Inbox"
      }
    }
  }
}
```

The client starts the server. For a standalone stdio launch from the checkout, use `npm run --silent mcp`. For hosted accounts, pass the two hosted environment variables to the server process.

Try **“Save this post to Field notes”** with a link, or **“Save this image to Field notes and give me the tile link.”** For an image, the client must provide the attachment as bytes, an accessible file or a URL.

- `list_boards` accepts an optional `query` and lists owned destinations with names, IDs and visibility.
- `save_post` accepts `board` (exact name or ID) and the `url` of a post or page. It returns the number of photos saved.
- `save_image` accepts `board` (exact name or ID) and exactly one of `url`, `base64` (raw encoded bytes) or `file`. File access is available only inside the configured image directory. Omit that environment variable to disable file input. For uploads you can add `title` and `source_url`. Pass `product_url` with any input to link to a retailer while preserving the original source. The CLI accepts the product URL after the image argument. For example, `npm run --silent capture -- save "Wardrobe" loafers.jpg https://example.com/loafers`.
- When names collide, use `list_boards` and select the intended ID. The agent should return the saved tile link. A public destination makes the image public.

## iPhone Shortcut for post links

Create a shortcut named **Save post to Field notes**. Enable **Show in Share Sheet** for **URLs**, **Safari web pages** and **Text**. Start with **Get URLs from Input** on Shortcut Input, then **Get Item from List** for the first item. Share a post from the Instagram app to run it.

- **Hosted account** — Add **Get Contents of URL** with `https://YOUR-HOST/api/tiles` and method **POST**. Add the `Authorization` header described below. Choose **JSON** for Request Body with two **Text** fields, `url` set to the item and `board_id` set to the board UUID. Finish by showing `error.message` if the response has one.
- **Personal Mac Mini** — Follow the Personal steps below, but skip Base64 Encode and set the **Input** of **Run Script over SSH** to the item. The same command accepts a link.

## iPhone Shortcut for X posts

This reads the photos from the post you have open, so X must be open in Safari rather than the X app. In the iPhone’s Settings, under **Shortcuts > Advanced**, turn on **Allow Running Scripts**. Create a shortcut named **Save X post to Field notes**, and enable **Show in Share Sheet** for **Safari web pages** only.

1. Add **Run JavaScript on Web Page** with Shortcut Input as the page. Replace its script with the one below, using your board UUID.

```js
const id = location.pathname.match(/\/status\/(\d+)/)?.[1];
const photos = [...document.querySelectorAll(`a[href*="/status/${id}/photo/"] img`)];
completion(JSON.stringify({
  board_id: "BOARD-UUID",
  url: location.href,
  image_urls: photos.map(({ src }) => {
    const photo = new URL(src);
    photo.searchParams.set("name", "orig");
    return photo.href;
  }),
}));
```

2. Send the result to Boardwalker.
   - **Hosted account** — Add **Get Contents of URL** with `https://YOUR-HOST/api/tiles` and method **POST**. Add the `Authorization` header described below and a `Content-Type` header of `application/json`. Choose **File** for Request Body and select the JavaScript result.
   - **Personal Mac Mini** — Use **Run Script over SSH** as in the Personal steps below, with the JavaScript result as **Input**. Skip Base64 Encode. The destination comes from the board UUID in the command.
3. Add **Show Result** to see the saved tile or the error.

To save a post, open its own page in Safari, wait for the photos to load, and share it to the shortcut.

## iPhone Shortcut for images

Create a shortcut named **Save to Field notes**. Enable **Show in Share Sheet** for **Images**. Use **Convert Image** on Shortcut Input and choose **JPEG** for iPhone photos. For multiple images, wrap conversion and upload in **Repeat with Each** and convert the Repeat Item. Upload files up to 50 MiB each. Boardwalker compresses large stills on the server to 10 MiB or less, reducing resolution only when necessary. The saved copy may be WebP. Animated files keep their animation and can exceed 10 MiB. Hosting providers may impose lower request limits. Find the destination UUID in the board URL after `/boards/` or with the boards command above.

### Hosted account

1. Add **Get Contents of URL** with `https://YOUR-HOST/api/tiles` and method **POST**.
2. Under Headers, add `Authorization` with the value `Bearer YOUR-API-KEY`. Use a dedicated key and keep the configured shortcut private.
3. Choose **Form** for Request Body. Add a **File** field named `file` with Converted Image, and a **Text** field named `board_id` with the board UUID. Let Shortcuts set the multipart content type.
4. Use **Get Dictionary Value** for `data.1.id` and show the resulting tile ID. If the response has `error.message`, show that message instead.

### Personal Mac Mini

Use **Run Script over SSH** with the Mac Mini as the host, Remote Login enabled for your account, and SSH key authentication. The phone needs a network path to the Mac. The web app stays on loopback.

1. **Base64 Encode** the converted JPEG with line breaks disabled.
2. Set the **Input** of **Run Script over SSH** to the Base64 Encoded result. The script reads standard input. Use the absolute Node and checkout paths on the Mac and the board UUID.

```sh
/absolute/path/to/node /absolute/path/to/boardwalker/scripts/capture.mjs save BOARD-UUID -
```

3. Use **Show Result** on the returned JSON to confirm the board and tile. Open the saved tile on the Mac. The loopback URL is local to that machine.
