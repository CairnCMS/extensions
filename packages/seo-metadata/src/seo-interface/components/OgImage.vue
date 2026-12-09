<script setup lang="ts">
import { useApi, useStores } from '@cairncms/extensions-sdk';
import { computed, ref, watch } from 'vue';

import { useSeoI18n } from '../../lang/use-seo-i18n';
import { parseImageReference, storedReferenceFor } from '../../shared/image-reference';
import { formatFilesize, isPlainObject } from '../../shared/utils';

interface FileDetails {
	id: string;
	type: string | null;
	filesize: number | null;
	width: number | null;
	height: number | null;
	filename_download: string | null;
	title?: string | null;
	modified_on?: string | null;
}

interface ImageInterfaceProps {
	value?: unknown;
	disabled?: boolean;
	folder?: string;
	crop?: boolean;
	letterbox?: boolean;
	width?: string;
	inOgPreview?: boolean;
}

const FILE_FIELDS = ['id', 'title', 'width', 'height', 'filesize', 'type', 'filename_download', 'modified_on'];

const props = withDefaults(defineProps<ImageInterfaceProps>(), {
	disabled: false,
	folder: undefined,
	crop: false,
	letterbox: false,
	width: 'auto',
	inOgPreview: false,
});

const emit = defineEmits<{
	input: [value: string | null];
}>();

const api = useApi();
const { useCollectionsStore, usePermissionsStore, useNotificationsStore } = useStores();
const { t, te } = useSeoI18n();

// The collections store only holds collections the user can read. Core's uploader and file drawer need it.
const canReadFiles = computed(() => !!useCollectionsStore().getCollection('directus_files'));
const canUpdateFiles = computed(() => usePermissionsStore().hasPermission('directus_files', 'update'));

const reference = computed(() => parseImageReference(props.value));
const fileId = computed(() => (reference.value.kind === 'file' ? reference.value.id : null));

const loading = ref(false);
const image = ref<FileDetails | null>(null);

// The file ID the shown details were loaded for, spelled as in the stored value. Selection checks compare
// against this and never against `image.id`: PostgreSQL returns IDs in lowercase, and SQLite can hold two
// IDs that differ only by letter case.
const detailsFor = ref<string | null>(null);

const imageError = ref<string | null>(null);
const detailsOpen = ref(false);
const draft = ref<{ fileId: string; edits: Record<string, unknown>; submission: number } | null>(null);

let generation = 0;
let submissions = 0;

const previewPath = computed(() => {
	if (!image.value?.type || !fileId.value) return null;

	if (image.value.type.includes('svg')) return `/assets/${fileId.value}`;

	if (image.value.type.includes('image')) {
		const fit = props.crop ? 'cover' : 'contain';
		const query = new URLSearchParams({ key: `system-large-${fit}` });
		if (image.value.modified_on) query.set('cache-buster', image.value.modified_on);
		return `/assets/${fileId.value}?${query.toString()}`;
	}

	return null;
});

const meta = computed(() => {
	if (!image.value) return null;
	const { filesize, width, height, type } = image.value;
	const size = formatFilesize(filesize ?? 0);

	return width && height ? `${width}x${height} • ${size} • ${type}` : `${size} • ${type}`;
});

const draftEdits = computed(() =>
	draft.value && draft.value.fileId === detailsFor.value ? draft.value.edits : undefined
);

function errorCode(error: unknown): string {
	const err = error as { response?: { data?: { errors?: Array<{ extensions?: { code?: string } }> } } } | undefined;
	const code = err?.response?.data?.errors?.[0]?.extensions?.code;
	return code && te(`errors.${code}`) ? code : 'UNKNOWN';
}

function notifyError(error: unknown) {
	const code = errorCode(error);

	useNotificationsStore().add({
		title: t(`errors.${code}`),
		type: 'error',
		code,
		dialog: true,
		error: error as Error,
	});
}

async function loadDetails(id: string, { quiet = false } = {}): Promise<boolean> {
	const current = ++generation;
	const stale = () => current !== generation || fileId.value !== id;
	if (!quiet) loading.value = true;
	imageError.value = null;

	try {
		const response = await api.get(`/files/${id}`, { params: { fields: FILE_FIELDS } });
		if (stale()) return false;
		image.value = response.data.data;
		detailsFor.value = id;
		return true;
	} catch (error) {
		if (stale()) return false;

		if (!quiet) {
			image.value = null;
			detailsFor.value = null;
			imageError.value = errorCode(error);
		}

		return false;
	} finally {
		if (current === generation) loading.value = false;
	}
}

function resetSilently() {
	generation += 1;
	loading.value = false;
	image.value = null;
	detailsFor.value = null;
	imageError.value = null;
	detailsOpen.value = false;
}

function setImage(file: unknown) {
	// The uploader emits null after a failed upload and has already reported the error
	if (!isPlainObject(file) || typeof file.id !== 'string') return;

	draft.value = null;
	emit('input', storedReferenceFor(file as { id: string; filename_disk?: unknown }));
}

function remove() {
	resetSilently();
	draft.value = null;
	emit('input', null);
}

function onPreviewError(error: unknown) {
	imageError.value = errorCode(error);
}

async function download() {
	if (!fileId.value || !image.value) return;

	const id = fileId.value;
	const filename = image.value.filename_download || id;

	try {
		const response = await api.get(`/assets/${id}`, { params: { download: true }, responseType: 'blob' });
		const url = URL.createObjectURL(response.data);
		const anchor = document.createElement('a');
		anchor.href = url;
		anchor.download = filename;
		document.body.append(anchor);
		anchor.click();
		anchor.remove();
		URL.revokeObjectURL(url);
	} catch (error) {
		notifyError(error);
	}
}

/**
 * Saves the file-details drawer straight to the file. The drawer hands back staged edits for a parent
 * form, and this field has none, so the save happens here. It never changes the stored SEO value.
 */
async function saveDetails(edits: Record<string, unknown>) {
	const selected = detailsFor.value;
	const id = image.value?.id;
	if (!selected || !id) return;

	const submission = ++submissions;
	const { id: _primaryKey, ...payload } = edits;

	try {
		await api.patch(`/files/${id}`, payload);
	} catch (error) {
		if (submission === submissions && fileId.value === selected) {
			draft.value = { fileId: selected, edits: payload, submission };
		}

		notifyError(error);
		return;
	}

	if (draft.value && draft.value.submission < submission) draft.value = null;
	if (fileId.value !== selected) return;

	const refreshed = await loadDetails(selected, { quiet: true });

	if (!refreshed && fileId.value === selected) {
		useNotificationsStore().add({ title: t('seo_plugin.ui.details_refresh_failed'), type: 'warning' });
	}
}

watch(
	() => props.value,
	(newValue, oldValue) => {
		if (newValue === oldValue) return;

		const next = parseImageReference(newValue);

		if (next.kind !== 'file' || !canReadFiles.value) {
			resetSilently();
			draft.value = null;
			return;
		}

		if (next.id !== detailsFor.value) {
			if (draft.value && draft.value.fileId !== next.id) draft.value = null;
			loadDetails(next.id);
		} else if (loading.value) {
			// Back on the image still shown while another one was loading
			generation += 1;
			loading.value = false;
		}
	},
	{ immediate: true }
);
</script>

<template>
	<div class="image" :class="[width, { crop, 'og-preview-mode': inOgPreview }]">
		<v-skeleton-loader v-if="loading" type="input-tall" />
		<v-notice v-else-if="!canReadFiles" class="disabled-placeholder" center icon="hide_image">
			{{ t('seo_plugin.ui.no_file_access') }}
		</v-notice>
		<div v-else-if="reference.kind === 'external' || reference.kind === 'invalid'" class="reference-notice">
			<v-notice type="warning" icon="link_off">
				{{ reference.kind === 'external' ? t('seo_plugin.ui.image_external') : t('seo_plugin.ui.image_invalid') }}
			</v-notice>
			<v-button v-if="!disabled" secondary small @click="remove">
				{{ t('deselect') }}
			</v-button>
		</div>
		<v-notice v-else-if="disabled && reference.kind === 'empty'" class="disabled-placeholder" center icon="hide_image">
			{{ t('no_file_selected') }}
		</v-notice>
		<div v-else-if="reference.kind === 'file'" class="image-preview">
			<div v-if="imageError || !previewPath" class="image-error">
				<v-icon large :name="imageError === 'UNKNOWN' ? 'error' : 'info'" />
				<span class="message">
					{{ imageError ? t(`errors.${imageError}`) : t('errors.UNSUPPORTED_MEDIA_TYPE') }}
				</span>
			</div>
			<v-image
				v-else
				:src="previewPath"
				:class="{ 'is-letterbox': letterbox }"
				:alt="image?.title || ''"
				role="presentation"
				@error="onPreviewError"
			/>
			<div class="shadow" />
			<div v-if="!disabled" class="actions">
				<template v-if="image && !imageError">
					<v-button v-tooltip="t('download')" icon rounded @click="download">
						<v-icon name="download" />
					</v-button>
					<v-button v-tooltip="t('edit')" icon rounded @click="detailsOpen = true">
						<v-icon name="open_in_new" />
					</v-button>
				</template>
				<v-button v-tooltip="t('deselect')" icon rounded @click="remove">
					<v-icon name="close" />
				</v-button>
			</div>
			<div v-if="image && !imageError" class="file-info">
				<div class="title">
					{{ image.title }}
				</div>
				<div class="meta">
					{{ meta }}
				</div>
			</div>
			<drawer-item
				v-if="!disabled && image && !imageError"
				v-model:active="detailsOpen"
				:disabled="!canUpdateFiles"
				collection="directus_files"
				:primary-key="image.id"
				:edits="draftEdits"
				@input="saveDetails"
			/>
		</div>
		<v-upload v-else from-library from-url :folder="folder" @input="setImage" />
	</div>
</template>

<style lang="scss" scoped>
.image-preview {
	position: relative;
	width: 100%;
	height: var(--input-height-tall);
	overflow: hidden;
	background-color: var(--background-page);
	border-radius: var(--border-radius);

	img {
		z-index: 1;
		width: 100%;
		height: 100%;
		max-height: inherit;
		object-fit: contain;

		&.is-letterbox {
			padding: 2rem;
		}
	}
}

.image {
	&.full,
	&.fill {
		.image-preview {
			height: auto;
			max-height: 25rem;
		}
	}

	&.crop {
		.image-preview img {
			object-fit: cover;
		}
	}

	&.og-preview-mode {
		position: absolute;
		top: 0;
		left: 0;
		width: 100%;
		height: 100%;

		.image-preview,
		.disabled-placeholder,
		.reference-notice {
			height: 100%;
			border-radius: 0;
		}

		.v-upload {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			height: 100%;
			display: flex;
			align-items: center;
			justify-content: center;
			background-color: var(--background-page);
		}

		img {
			object-fit: cover;
		}

		.actions {
			z-index: 10;
			top: 50%;
			transform: translateY(-50%);
		}

		.file-info {
			z-index: 10;
			opacity: 0;
			transform: translateY(0.625rem);
			transition: opacity var(--fast) var(--transition), transform var(--fast) var(--transition);
		}

		.shadow {
			z-index: 5;
			opacity: 0;
			transition: opacity var(--fast) var(--transition), height var(--fast) var(--transition);
		}

		.image-preview:focus-within,
		.image-preview:hover {
			.shadow {
				opacity: 1;
				height: 100%;
				background: linear-gradient(180deg, rgb(38 50 56 / 0) 0%, rgb(38 50 56 / 0.5) 100%);
			}

			.file-info {
				opacity: 1;
				transform: translateY(0);
			}
		}
	}
}

.reference-notice {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	justify-content: center;
	gap: 0.5rem;
	padding: 0.75rem;
	background-color: var(--background-page);
}

.image-error {
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	width: 100%;
	height: 100%;
	color: var(--foreground-subdued);
	background-color: var(--background-normal);

	.v-icon {
		margin-bottom: 0.375rem;
	}

	.message {
		max-width: 18.75rem;
		padding: 0 1rem;
		text-align: center;
	}
}

.shadow {
	position: absolute;
	bottom: 0;
	left: 0;
	z-index: 2;
	width: 100%;
	height: 2.5rem;
	overflow: hidden;
	line-height: 1;
	white-space: nowrap;
	text-overflow: ellipsis;
	background: linear-gradient(180deg, rgb(38 50 56 / 0) 0%, rgb(38 50 56 / 0.25) 100%);
	transition: height var(--fast) var(--transition);
}

.actions {
	--v-button-color: var(--foreground-subdued);
	--v-button-background-color: var(--white);
	--v-button-color-hover: var(--foreground-normal);
	--v-button-background-color-hover: var(--white);

	position: absolute;
	top: 30%;
	left: 0;
	z-index: 3;
	display: flex;
	justify-content: center;
	width: 100%;

	.v-button {
		margin-right: 0.75rem;
		transform: translateY(0.625rem);
		opacity: 0;
		transition: var(--medium) var(--transition);
		transition-property: opacity transform;

		@for $i from 0 through 4 {
			&:nth-of-type(#{$i + 1}) {
				transition-delay: $i * 25ms;
			}
		}
	}

	.v-button:last-child {
		margin-right: 0;
	}
}

.file-info {
	position: absolute;
	bottom: 0;
	left: 0;
	z-index: 3;
	width: 100%;
	padding: 0.5rem 0.75rem;
	line-height: 1.2;
}

.title {
	color: var(--white);
}

.meta {
	height: 1.0625rem;
	max-height: 0;
	overflow: hidden;
	color: rgb(255 255 255 / 0.75);
	transition: max-height var(--fast) var(--transition);
}

.image-preview:focus-within,
.image-preview:hover {
	.shadow {
		height: 100%;
		background: linear-gradient(180deg, rgb(38 50 56 / 0) 0%, rgb(38 50 56 / 0.5) 100%);
	}

	.actions .v-button {
		transform: translateY(0);
		opacity: 1;
	}

	.meta {
		max-height: 1.0625rem;
	}
}

.disabled-placeholder {
	height: var(--input-height-tall);
}
</style>
