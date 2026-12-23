import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ArrowDownLeft, ArrowUpRight, Users, ImagePlus, X, Camera, Receipt } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { api, ApiError } from '../../services/api.js';
import { amountString, today } from '../../utils/format.js';
import { openReceiptWindow, closeReceiptWindow, printEntryReceipt } from '../../utils/receipt.js';
import { Button, Field, FormError } from '../UI.jsx';
import { useToast } from '../Toast.jsx';
import { useOnline } from '../../hooks/useOnline.js';
import { MemberSelect } from '../MemberSelect.jsx';
import { ImageViewer } from '../ImageViewer.jsx';

function fileToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read one of the selected images.'));
    reader.readAsDataURL(blob);
  });
}
async function compressImage(file) {
  if (!file.type.startsWith('image/')) throw new Error('Only image files can be attached.');
  if (file.size > 20000000) throw new Error('Choose an image smaller than 20 MB.');
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = sourceUrl;
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; });
    const scale = Math.min(1, 1500 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.68));
    if (!blob) throw new Error('Could not process one of the selected images.');
    if (blob.size > 500000) blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.45));
    if (!blob || blob.size > 600000) throw new Error('One image is too large after compression. Please choose a smaller image.');
    return { name: file.name.slice(0, 120) || 'attachment.jpg', contentType: 'image/jpeg', data: await fileToDataUrl(blob) };
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

export function EntryForm({ type = 'in', entry, onSuccess, onAmountChange }) {
  const { user } = useAuth(), client = useQueryClient(), notify = useToast(), online = useOnline(), key = useRef(crypto.randomUUID());
  const [form, setForm] = useState(() => ({
    type: entry?.type || type,
    amount: entry ? amountString(entry.amountMinor) : '',
    title: entry?.title || '',
    memberId: entry?.memberId || '',
    ...(user.role !== 'cashier' ? { occurredOn: entry?.occurredOn || today(user.timezone) } : {}),
  }));
  const [files, setFiles] = useState([]);
  const [previewImage, setPreviewImage] = useState(null);
  const [receiptToRetry, setReceiptToRetry] = useState(null);
  const existingImagesQuery = useQuery({
    queryKey: ['entry-images', entry?.id],
    queryFn: ({ signal }) => api(`/entries/${entry.id}/images`, { signal }),
    enabled: Boolean(entry?.id && entry.imageCount > 0),
  });
  const filesRef = useRef(files);
  const [localError, setLocalError] = useState(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const videoRef = useRef(null);
  const cameraStreamRef = useRef(null);
  useEffect(() => { filesRef.current = files; }, [files]);
  useEffect(() => () => filesRef.current.forEach((item) => URL.revokeObjectURL(item.preview)), []);
  useEffect(() => () => cameraStreamRef.current?.getTracks().forEach((track) => track.stop()), []);
  useEffect(() => {
    if (!cameraOpen || !cameraStreamRef.current || !videoRef.current) return;
    videoRef.current.srcObject = cameraStreamRef.current;
    const playback = videoRef.current.play();
    playback?.catch(() => setCameraError('Could not start the camera preview. Check browser camera permissions.'));
    return () => { if (videoRef.current) videoRef.current.srcObject = null; };
  }, [cameraOpen]);
  const printSavedReceipt = (savedEntry, receiptWindow) => {
    setReceiptToRetry(null);
    printEntryReceipt(savedEntry, user.currency, (message, toastType) => {
      setReceiptToRetry(savedEntry);
      notify(`Cash ${savedEntry.type} recorded. ${message}`, toastType);
    }, receiptWindow);
  };
  const mutation = useMutation({
    mutationFn: async ({ data }) => {
      const images = files.length ? await Promise.all(files.map((item) => compressImage(item.file))) : (entry ? undefined : []);
      const payload = { ...data, ...(images !== undefined ? { images } : {}) };
      return api(entry ? `/entries/${entry.id}` : '/entries', {
        method: entry ? 'PATCH' : 'POST',
        body: entry ? { ...payload, version: entry.version } : payload,
        headers: entry ? {} : { 'Idempotency-Key': key.current },
      });
    },
    onSuccess: (result, { receiptWindow }) => {
      client.invalidateQueries({ queryKey: ['entries'] });
      client.invalidateQueries({ queryKey: ['dashboard'] });
      client.invalidateQueries({ queryKey: ['activity'] });
      if (entry?.id) client.invalidateQueries({ queryKey: ['entry-images', entry.id] });
      notify(entry ? 'Entry updated.' : `Cash ${form.type} recorded.`);
      if (!entry) {
        setForm({ type, amount: '', title: '', memberId: '', ...(user.role !== 'cashier' ? { occurredOn: today(user.timezone) } : {}) });
        files.forEach((item) => URL.revokeObjectURL(item.preview));
        setFiles([]);
        key.current = crypto.randomUUID();
        onAmountChange?.(0);
        // Print the server-confirmed entry (including the saved account and date).
        if (result?.entry) {
          printSavedReceipt(result.entry, receiptWindow);
        } else {
          closeReceiptWindow(receiptWindow);
          notify('Entry recorded, but receipt details were unavailable.', 'error');
        }
      }
      onSuccess?.();
    },
    onError: (_error, { receiptWindow }) => {
      // Do not print or leave the pending popup open if the entry was not saved.
      closeReceiptWindow(receiptWindow);
    },
  });
  const change = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    key.current = crypto.randomUUID();
    setLocalError(null);
    mutation.reset();
    if (name === 'amount') onAmountChange?.(Math.round(Number(value) * 100) || 0);
  };
  const appendFiles = (incoming) => {
    if (!incoming.length) return false;
    if (files.length + incoming.length > 4) {
      setLocalError(new ApiError('You can attach a maximum of four images.', 400, 'IMAGE_LIMIT'));
      return false;
    }
    setFiles((current) => [...current, ...incoming.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
    key.current = crypto.randomUUID();
    setLocalError(null);
    mutation.reset();
    return true;
  };
  const addFiles = (event) => {
    appendFiles(Array.from(event.target.files || []));
    event.target.value = '';
  };
  const closeCamera = () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraReady(false);
    setCameraOpen(false);
  };
  const openCamera = async () => {
    if (files.length >= 4) {
      setLocalError(new ApiError('You can attach a maximum of four images.', 400, 'IMAGE_LIMIT'));
      return;
    }
    setCameraError('');
    setCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Live camera is unavailable in this browser. You can still use the device camera below.');
      setCameraOpen(true);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
    } catch (cameraException) {
      const message = cameraException?.name === 'NotAllowedError'
        ? 'Camera permission was blocked. Allow camera access in your browser, or use the device camera option below.'
        : cameraException?.name === 'NotFoundError'
          ? 'No camera was found. You can still upload an image from your device.'
          : 'Could not open the camera. Check browser permissions or use the device camera option below.';
      setCameraError(message);
      setCameraOpen(true);
    }
  };
  const capturePhoto = () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video?.videoHeight) {
      setCameraError('Camera is still starting. Please wait a moment and try again.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext('2d');
    if (!context) {
      setCameraError('Could not prepare the photo. Please try again.');
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        setCameraError('Could not capture this photo. Please try again.');
        return;
      }
      const photo = new File([blob], `cashbook-photo-${Date.now()}.jpg`, { type: 'image/jpeg' });
      if (appendFiles([photo])) closeCamera();
    }, 'image/jpeg', 0.88);
  };
  const addCameraFallbackFiles = (event) => {
    addFiles(event);
    closeCamera();
  };
  const removeFile = (index) => {
    if (files[index]) URL.revokeObjectURL(files[index].preview);
    setFiles((current) => current.filter((_, itemIndex) => itemIndex !== index));
    key.current = crypto.randomUUID();
    setLocalError(null);
    mutation.reset();
  };
  const submit = (event) => {
    event.preventDefault();
    if (mutation.isPending || !online) return;
    if (!/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/.test(form.amount) || Number(form.amount) <= 0) {
      setLocalError(new ApiError('Enter a positive amount with at most two decimal places.', 400, 'VALIDATION_ERROR', { amount: 'Enter a positive amount with at most two decimal places.' }));
      return;
    }
    if (!form.memberId) {
      setLocalError(new ApiError('Select the account this entry belongs to.', 400, 'BROTHER_REQUIRED', { memberId: 'Select an account.' }));
      return;
    }
    setLocalError(null);
    // Open synchronously so Chrome does not block the popup after image processing/API calls.
    const receiptWindow = entry ? null : openReceiptWindow(true);
    mutation.mutate({ data: form, receiptWindow });
  };
  const error = localError || mutation.error;
  return (
    <form onSubmit={submit} className="entry-form">
      <FormError error={error} />
      <fieldset disabled={mutation.isPending || !online} className="fieldset-reset">
        <div className={`amount-field ${form.type}`}>
          <label htmlFor={entry ? 'edit-amount' : 'entry-amount'}>Amount <span>{user.currency}</span></label>
          <div className="amount-input"><span>{user.currency === 'PKR' ? 'Rs' : user.currency}</span>
            <input id={entry ? 'edit-amount' : 'entry-amount'} name="amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={form.amount} onChange={change} required aria-invalid={!!error?.fields?.amount} />
          </div>
        </div>
        <Field label="Description" error={error?.fields?.title}>
          <input name="title" value={form.title} onChange={change} placeholder={form.type === 'in' ? 'e.g. Payment received' : 'e.g. Office rent'} required minLength={2} maxLength={100} />
        </Field>
        <div className="form-grid entry-extra-fields">
          <div className="field"><MemberSelect value={form.memberId} onChange={(value) => { setForm((current) => ({ ...current, memberId: value })); key.current = crypto.randomUUID(); setLocalError(null); mutation.reset(); }} label="Account" allowAll={false} required stacked includeArchived={Boolean(entry)} includeDeleted={Boolean(entry)} />{error?.fields?.memberId && <span className="field-error">{error.fields.memberId}</span>}</div>
          {user.role !== 'cashier' && <Field label="Entry date" error={error?.fields?.occurredOn}>
            <input type="date" name="occurredOn" min="2000-01-01" max={today(user.timezone)} value={form.occurredOn} onChange={change} required />
          </Field>}
        </div>
        <div className="attachment-field">
          <div className="attachment-label"><span><ImagePlus size={17} /> Attach images</span><small>{files.length}/4 images</small></div>
          <div className="image-action-row">
            <label className="image-upload-button"><ImagePlus size={17} /> Upload images<input type="file" accept="image/jpeg,image/png,image/webp,image/*" multiple onChange={addFiles} disabled={files.length >= 4} /></label>
            <button type="button" className="image-upload-button image-camera-trigger" onClick={openCamera} disabled={files.length >= 4}><Camera size={17} /> Take photo</button>
          </div>
          {files.length > 0
            ? <div className="image-preview-grid">{files.map((item, index) => <div className="image-preview" key={`${item.file.name}-${index}`}><button type="button" className="image-preview-open" onClick={() => setPreviewImage(item.preview)} aria-label={`View attachment ${index + 1} full screen`}><img src={item.preview} alt={`Attachment ${index + 1}`} /></button><button type="button" onClick={() => removeFile(index)} aria-label="Remove image"><X size={15} /></button></div>)}</div>
            : entry?.imageCount > 0
              ? existingImagesQuery.isPending
                ? <small className="muted">Loading existing images…</small>
                : existingImagesQuery.isError
                  ? <small className="field-error">{existingImagesQuery.error.message}</small>
                  : <div className="image-preview-grid">{(existingImagesQuery.data?.images || []).map((image, index) => <div className="image-preview" key={`${image.name}-${index}`}><button type="button" className="image-preview-open" onClick={() => setPreviewImage(image.data)} aria-label={`View existing attachment ${index + 1} full screen`}><img src={image.data} alt={image.name || `Existing attachment ${index + 1}`} /></button></div>)}</div>
              : null}
          <small className="attachment-hint">Add up to four images using your camera or device storage. Images are resized and compressed before saving (maximum 600 KB each). {entry?.imageCount ? (files.length ? 'New images will replace the existing attachments.' : `${entry.imageCount} existing image(s) will be kept.`) : ''}</small>
        </div>
        <div className="entry-form-footer">
          <span><Users size={15} /> Saved under the selected account's ledger</span>
          <Button variant={form.type === 'out' ? 'coral' : 'primary'} loading={mutation.isPending} disabled={!online}>
            {entry ? <Check size={18} /> : form.type === 'in' ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
            {entry ? 'Save changes' : `Record cash ${form.type}`}
          </Button>
        </div>
      </fieldset>
      {receiptToRetry && <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={() => printSavedReceipt(receiptToRetry)}><Receipt size={17} /> Print saved receipt</Button>}
      <ImageViewer src={previewImage} alt="Cash entry attachment" onClose={() => setPreviewImage(null)} />
      {cameraOpen && <div className="camera-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCamera(); }}>
        <section className="camera-dialog" role="dialog" aria-modal="true" aria-labelledby="camera-dialog-title">
          <div className="camera-dialog-header">
            <div><h3 id="camera-dialog-title">Take a photo</h3><p>Point the camera at the receipt or document, then capture it.</p></div>
            <button type="button" className="icon-button" aria-label="Close camera" onClick={closeCamera}><X size={19} /></button>
          </div>
          {cameraStreamRef.current
            ? <div className="camera-video-frame"><video ref={videoRef} autoPlay playsInline muted onLoadedMetadata={() => setCameraReady(true)} /></div>
            : <div className="camera-unavailable"><Camera size={30} /><p>{cameraError || 'Camera preview is unavailable.'}</p></div>}
          {cameraError && cameraStreamRef.current && <p className="camera-error" role="alert">{cameraError}</p>}
          <div className="camera-dialog-actions">
            {cameraStreamRef.current
              ? <button type="button" className="button primary" onClick={capturePhoto} disabled={!cameraReady}><Camera size={17} /> Capture photo</button>
              : <label className="image-upload-button"><Camera size={17} /> Use device camera<input type="file" accept="image/*" capture="environment" onChange={addCameraFallbackFiles} /></label>}
            <button type="button" className="button secondary" onClick={closeCamera}>Cancel</button>
          </div>
        </section>
      </div>}
    </form>
  );
}
