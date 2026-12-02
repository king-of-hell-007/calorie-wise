import { useState, useRef, useEffect } from 'react';
import { Camera, Upload, X, Loader2, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import heroNutrition from '@/assets/hero-nutrition.jpg';

interface ImageUploadProps {
  onAnalyze: (imageFile: File) => void;
  isAnalyzing: boolean;
}

export const ImageUpload = ({ onAnalyze, isAnalyzing }: ImageUploadProps) => {
  const [selectedImage, setSelectedImage] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [isCameraMode, setIsCameraMode] = useState<boolean>(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string>('');
  const [loadingSample, setLoadingSample] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [stream]);

  const handleFileSelect = (file: File) => {
    if (file && file.type.startsWith('image/')) {
      setSelectedImage(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    }
  };

  const handleLoadSampleMeal = async () => {
    setLoadingSample(true);
    try {
      const response = await fetch(heroNutrition);
      const blob = await response.blob();
      const file = new File([blob], 'sample-meal-plate.jpg', { type: blob.type || 'image/jpeg' });
      handleFileSelect(file);
    } catch (err) {
      console.error('Failed to load sample image:', err);
    } finally {
      setLoadingSample(false);
    }
  };

  const handleUploadClick = () => {
    fileInputRef.current?.click();
  };

  const startCamera = async () => {
    setCameraError('');
    setIsCameraMode(true);

    try {
      const constraints = {
        video: {
          facingMode: 'environment',
          width: { ideal: 1280, max: 1920 },
          height: { ideal: 720, max: 1080 },
          aspectRatio: { ideal: 16 / 9 },
        },
      };

      let mediaStream;
      try {
        mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch {
        mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
      }

      setStream(mediaStream);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play().catch(console.error);
      }
    } catch (error: any) {
      console.error('Camera access error:', error);
      const errorMessage =
        error.name === 'NotAllowedError'
          ? 'Camera access denied. Allow camera permissions in your browser settings or upload an image file.'
          : error.name === 'NotFoundError'
          ? 'No camera detected on this device. Please use the upload option instead.'
          : 'Unable to access camera. Please upload a photo from your device.';
      setCameraError(errorMessage);
      setIsCameraMode(false);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setIsCameraMode(false);
    setCameraError('');
  };

  const capturePhoto = () => {
    if (videoRef.current && canvasRef.current) {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');

      if (context) {
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        context.drawImage(video, 0, 0, canvas.width, canvas.height);

        canvas.toBlob(
          (blob) => {
            if (blob) {
              const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
              const file = new File([blob], `camera-capture-${timestamp}.jpg`, {
                type: 'image/jpeg',
              });
              handleFileSelect(file);
              stopCamera();
            }
          },
          'image/jpeg',
          0.88
        );
      }
    }
  };

  const handleRemoveImage = () => {
    setSelectedImage(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl('');
    }
  };

  const handleAnalyze = () => {
    if (selectedImage) {
      onAnalyze(selectedImage);
    }
  };

  if (isCameraMode) {
    return (
      <div className="w-full max-w-2xl mx-auto space-y-4">
        <Card className="overflow-hidden border border-border shadow-medium">
          <div className="relative bg-black">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-72 sm:h-96 object-cover touch-none"
            />
            <canvas ref={canvasRef} className="hidden" />

            <div className="absolute bottom-5 left-1/2 -translate-x-1/2">
              <Button
                onClick={capturePhoto}
                disabled={!!cameraError}
                size="lg"
                className="bg-white hover:bg-white/90 text-slate-900 font-semibold w-14 h-14 rounded-full p-0 shadow-medium border-4 border-white/40"
              >
                <Camera className="w-6 h-6" />
              </Button>
            </div>

            <Button
              onClick={stopCamera}
              size="sm"
              variant="secondary"
              className="absolute top-4 right-4 w-9 h-9 rounded-full p-0 bg-black/60 hover:bg-black/80 text-white"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="p-4 bg-card text-center">
            <p className="text-xs text-muted-foreground">
              Frame the entire plate from directly above for the most accurate gram estimation
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl mx-auto space-y-6">
      {cameraError && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-center justify-between">
          <span>{cameraError}</span>
          <button onClick={() => setCameraError('')} className="ml-3 font-semibold underline">
            Dismiss
          </button>
        </div>
      )}

      {!selectedImage ? (
        <Card className="border border-border bg-card shadow-soft">
          <div className="p-6 sm:p-10 space-y-6">
            <div className="text-center space-y-1.5">
              <h2 className="text-lg font-semibold text-foreground">
                Capture or Upload Meal Photo
              </h2>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Include the full plate in good lighting. We identify each food component and estimate portion weights in grams.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Button
                size="lg"
                onClick={startCamera}
                className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-28 rounded-xl flex-col gap-2.5 shadow-soft"
              >
                <Camera className="w-6 h-6" />
                <span>Use Camera</span>
              </Button>
              <Button
                variant="outline"
                size="lg"
                onClick={handleUploadClick}
                className="font-semibold h-28 rounded-xl border-border hover:bg-secondary flex-col gap-2.5"
              >
                <Upload className="w-6 h-6 text-primary" />
                <span>Upload Image File</span>
              </Button>
            </div>

            <div className="pt-4 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>Supported formats: JPEG, PNG, WebP, HEIC</span>
              <button
                type="button"
                onClick={handleLoadSampleMeal}
                disabled={loadingSample}
                className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{loadingSample ? 'Loading sample...' : 'Load Sample Plate Photo'}</span>
              </button>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden border border-border bg-card shadow-medium">
          <div className="relative bg-muted">
            <img
              src={previewUrl}
              alt="Selected meal plate"
              referrerPolicy="no-referrer"
              className="w-full h-64 sm:h-80 object-cover"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={handleRemoveImage}
              className="absolute top-3 right-3 h-9 w-9 rounded-full p-0 bg-black/65 hover:bg-black/80 text-white border-0"
              disabled={isAnalyzing}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>File: {selectedImage.name}</span>
              <span className="font-mono tabular-nums">
                {Math.round(selectedImage.size / 1024)} KB
              </span>
            </div>
            <Button
              onClick={handleAnalyze}
              disabled={isAnalyzing}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-semibold h-12 rounded-xl"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Quantifying Portions & Macros...
                </>
              ) : (
                'Analyze Plate Nutrition'
              )}
            </Button>
          </div>
        </Card>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,image/heic,image/heif"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelect(file);
        }}
        className="hidden"
      />
    </div>
  );
};