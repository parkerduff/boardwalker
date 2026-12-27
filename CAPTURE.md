# Save to Boardwalker from an agent or phone

Use Node 22 or 24 and run `npm ci` in the Boardwalker checkout. Choose one destination.

- **Personal Mac Mini** — Start `npm run personal`. Run the capture commands in another terminal on that Mac. They default to `http://127.0.0.1:3000`.
- **Hosted account** — Create a dedicated API key in Settings. Supply `BOARDWALKER_URL` (the HTTPS site origin) and `BOARDWALKER_API_KEY` through your client’s environment. Board lookup requires `boards:read` and saving requires `tiles:write`. A fixed board UUID skips lookup. Keep the key in your client’s secret settings.

## Try one save

From the checkout, run these with an existing board and your own image.

```sh
npm run --silent capture -- boards
npm run --silent capture -- save "Field notes" ./photo.jpg
```

Use a public image or page URL in place of the filename to import by URL. Each save returns JSON with the board URL and tile URLs. Use a board UUID for a durable destination across renames. If a write times out, check the board before retrying because each new save can create a tile.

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

Try **“Save this image to Field notes and give me the tile link.”** The client must provide the attachment as bytes, an accessible file or a URL.

- `list_boards` accepts an optional `query` and lists owned destinations with names, IDs and visibility.
- `save_image` accepts `board` (exact name or ID) and exactly one of `url`, `base64` (raw encoded bytes) or `file`. File access is available only inside the configured image directory. Omit that environment variable to disable file input. For uploads you can add `title` and `source_url`. Pass `product_url` with any input to link to a retailer while preserving the original source. The CLI accepts the product URL after the image argument. For example, `npm run --silent capture -- save "Wardrobe" loafers.jpg https://example.com/loafers`.
- When names collide, use `list_boards` and select the intended ID. The agent should return the saved tile link. A public destination makes the image public.

## iPhone Shortcut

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
