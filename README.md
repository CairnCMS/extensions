# CairnCMS Extensions

First-party extensions for [CairnCMS](https://github.com/CairnCMS/cairncms), officially built and maintained by the
CairnCMS project.

Every extension in this repository publishes to npm under the `@cairncms` scope and installs like any other CairnCMS
extension: unpack the published package into your project's `extensions` folder, add it as an npm dependency, or bake
it into a custom Docker image. Each package's README walks through the options for different deployments.

## Extensions

| Extension | Description | Types |
| --- | --- | --- |
| [Address Completion](packages/address-completion) | Google-backed address autocomplete that saves one compact address record | Interface, Display, Endpoint |
| [Formatter](packages/formatter) | Normalize and format field values in Flows | Operation |
| [Live Preview](packages/live-preview) | Preview items on your site in a split pane beside the item editor | Item View |
| [SEO Metadata](packages/seo-metadata) | Edit page titles, descriptions, social images, and indexing hints for each item | Interface, Display |

Each package's README covers its installation, configuration, and
operator notes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Security

See [SECURITY.md](SECURITY.md) for the disclosure process.

## License

[GPL-3.0](LICENSE)
