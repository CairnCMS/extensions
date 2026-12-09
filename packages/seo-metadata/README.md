# SEO Metadata

Edit page titles, descriptions, and social sharing images in CairnCMS, with search and social previews. Check each item's SEO status from the collection list.

## Requirements

CairnCMS 1.8.0 or later in the 1.x series. The extension's labels are in English.

## Installation

After installation, refresh the admin app and check that **Settings > Extensions** shows SEO Metadata with a **Normal** health indicator.

### Docker Compose with `cairncms init`

For the default Compose stack, unpack the package into the mounted extensions folder. Run these commands from the project root containing `cairncms/docker-compose.yml`.

```bash
npm pack @cairncms/extension-seo-metadata@0.1.0
mkdir -p cairncms/extensions/cairncms-extension-seo-metadata
tar -xzf cairncms-extension-seo-metadata-0.1.0.tgz -C cairncms/extensions/cairncms-extension-seo-metadata --strip-components=1
rm cairncms-extension-seo-metadata-0.1.0.tgz
```

The scaffold enables extension auto-reload. If SEO Metadata is missing after refreshing the admin app, restart the CairnCMS service.

```bash
docker compose --project-directory cairncms -f cairncms/docker-compose.yml restart cairncms
```

For other deployments with a mounted extensions folder, unpack the package into a `cairncms-extension-seo-metadata` subfolder of the folder configured by `EXTENSIONS_PATH`.

### As an npm dependency

Use this method when you manage the dependencies of the Node.js process that runs CairnCMS. Install in the directory containing the `package.json` that CairnCMS reads for extensions (`PACKAGE_FILE_LOCATION`, which defaults to the process's working directory).

```bash
npm install --save-exact @cairncms/extension-seo-metadata@0.1.0
```

CairnCMS discovers the package from that project's `node_modules` when it starts. The default Compose stack runs from the image's own `package.json` and `node_modules`, so use the mounted folder for that setup.

### In a custom Docker image

```dockerfile
FROM node:22-alpine AS extensions
WORKDIR /ext
RUN npm pack @cairncms/extension-seo-metadata@0.1.0 && \
	mkdir -p seo-metadata && \
	tar -xzf cairncms-extension-seo-metadata-0.1.0.tgz -C seo-metadata --strip-components=1

FROM cairncms/cairncms:1.8.1
COPY --from=extensions --chown=node:node /ext/seo-metadata /cairncms/extensions/cairncms-extension-seo-metadata
```

Build the image and redeploy CairnCMS with it. A bind mount at `/cairncms/extensions`, including the one from `cairncms init`, hides the extension baked into that directory. Use the mounted-folder method if you keep that mount.

## Add an SEO field

1. Open **Settings > Data Model** and select a collection.
2. Create a field named `seo` and choose **SEO Interface**. Keep the JSON type.
3. Choose the [field options](#field-options) you need and save the field.
4. Open an item, enter a page title and meta description, and save the item.
5. To see status in the collection list, choose **SEO Display** in the field's display settings and add the `seo` column to the list.

[Connect the SEO field to your frontend](#use-the-metadata-on-your-website) to publish the metadata. The search preview uses your CairnCMS address. Check the published page to see the final metadata at its public URL.

## Field options

- **SEO Title Template** and **Meta Description Template** let editors fill in a title or description from other fields on the item.
- **Social Media Image** shows the image picker and a preview of the sharing card.
- **Focus Keyphrase** adds a **Keyphrase** tab that checks where a phrase appears. Use **Slug Field** and **Content Fields** to choose which fields the check reads.
- **Search Engine Controls** adds **No Index** and **No Follow** switches on the **Advanced** tab. Use these when your frontend reads them to set the page's robots directives.
- **Sitemap Controls** adds change frequency and priority on the **Advanced** tab. Enable it if your sitemap generator uses those values. **Default Change Frequency** and **Default Priority** appear as hints until the editor chooses a value.
- **Custom SEO Fields** adds fields for metadata your site uses, such as a canonical URL. Select **Required** to flag missing values in the editor and the SEO display.

## Generate from a template

Set a title template such as `{{title}} | My Website` to reuse the item's title. In the item form, click **Generate from template** beside the SEO title or meta description to fill that field using the current form values. Edit the generated text before saving if needed.

You can also use a field from a single related item through a many-to-one relation, such as `{{product.title}}`. A missing or unreadable field contributes an empty value.

## The social image

Enable **Social Media Image** to choose a file from the library or upload an image. To replace it, hover over the image, choose **Deselect**, then pick another. The original stays in the file library.

Use **Edit** on the preview to open the file's details. Saving the details updates the shared file immediately. Editors need read access to the file to preview it and update access to edit its details.

## List views and translations

Hover over an SEO status chip to see which fields need attention. Enable **Show Search Preview** in the display settings to include a preview in the popover. An empty SEO field displays `--`.

For translated content, use **SEO Display** on the SEO field in the translations collection. On the parent collection's translations field, choose the **Translations** display and use `{{seo}}` as the display template to see the status by language. Substitute your own field key if it differs from `seo`.

## Coming from the Directus Labs SEO plugin

Install SEO Metadata and migrate the existing field configuration, item values, and files with the rest of your collection. CairnCMS recognizes the existing `seo-interface` and `seo-display` selections from `@directus-labs/seo-plugin`.

Open a migrated item and check its title, description, and social image. If an imported image URL shows a notice, choose a file from the library to preview it in CairnCMS. If your site relied on the plugin filling in sitemap defaults, check how it handles missing values.

## Use the metadata on your website

Fetch the `seo` field with the rest of the item and use it to render metadata on your site. A populated field can look like this.

```json
{
	"title": "Trail Pack | Example Outfitters",
	"meta_description": "A 40 liter pack for multi-day trips, with a frame that carries heavy loads comfortably.",
	"focus_keyphrase": "trail pack",
	"og_image": "3f2a8c1e-4b6d-4e2f-9a1b-7c8d9e0f1a2b.jpg",
	"no_index": false,
	"no_follow": false,
	"sitemap": { "change_frequency": "weekly", "priority": "0.8" },
	"additional_fields": { "canonical": "https://example.com/packs/trail-pack" }
}
```

Apply your site's defaults when a value is missing. Sitemap selections are strings, including priorities such as `"0.8"`. For a library image, build the asset URL from the file ID at the start of `og_image`.

This server-side example reads metadata from the `pages` collection and falls back to the item's title.

```js
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const response = await fetch(`${CAIRNCMS_URL}/items/pages/${id}?fields=title,seo`, {
	headers: { Authorization: `Bearer ${TOKEN}` },
});

const { data: page } = await response.json();
const seo = page.seo ?? {};
const imageId = typeof seo.og_image === 'string' ? seo.og_image.match(FILE_ID)?.[0] : undefined;

const head = {
	title: seo.title || page.title,
	description: seo.meta_description,
	image: imageId ? `${CAIRNCMS_URL}/assets/${imageId}` : undefined,
	robots: [seo.no_index ? 'noindex' : 'index', seo.no_follow ? 'nofollow' : 'follow'].join(', '),
};
```

Use the values in `head` to render the title, description, Open Graph image, and robots tags. Give the public role read access to the selected image or serve it through your frontend so sharing services can load it.

## License

GPL-3.0-only. The package includes third-party code under its own terms, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
