import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  forwardRef,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import * as L from 'leaflet';
import { OpenStreetMapProvider } from 'leaflet-geosearch';

/** Before an address is set the map opens on Colombia, not on the whole world. */
const DEFAULT_CENTER: L.LatLngExpression = [4.6, -74.1];
const DEFAULT_ZOOM = 5;
/** Zoom once an address is placed: street level. */
const MARKER_ZOOM = 16;
const SEARCH_DEBOUNCE_MS = 350;
/** Lets a click on a suggestion land before the list closes on blur. */
const BLUR_CLOSE_MS = 150;
const MIN_QUERY_LENGTH = 3;
const MAX_RESULTS = 6;
const PIN_SIZE: L.PointTuple = [32, 40];

export interface AddressLocationValue {
  address: string;
  lat: number | null;
  lng: number | null;
}

export interface NominatimAddress {
  city?: string;
  town?: string;
  village?: string;
  state?: string;
  country?: string;
  postcode?: string;
}

export interface NominatimResult {
  display_name: string;
  lat?: string;
  lon?: string;
  address?: NominatimAddress;
}

interface GeosearchResult {
  x: number;
  y: number;
  label: string;
  raw: NominatimResult;
}

@Component({
  selector: 'app-address-map-picker',
  standalone: true,
  imports: [],
  templateUrl: './address-map-picker.html',
  styleUrl: './address-map-picker.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => AddressMapPickerComponent),
      multi: true,
    },
  ],
})
export class AddressMapPickerComponent implements ControlValueAccessor, OnDestroy {
  private readonly provider = new OpenStreetMapProvider({
    params: { addressdetails: 1, limit: MAX_RESULTS, 'accept-language': 'es' },
  });

  private readonly markerIcon = L.divIcon({
    className: 'custom-marker',
    html: '<span class="marker-pin"></span><span class="marker-shadow"></span>',
    iconSize: PIN_SIZE,
    iconAnchor: [PIN_SIZE[0] / 2, PIN_SIZE[1]],
  });

  private map?: L.Map;
  private marker?: L.Marker;
  private pendingCenter?: L.LatLngExpression;
  private searchTimeout?: ReturnType<typeof setTimeout>;
  private blurTimeout?: ReturnType<typeof setTimeout>;
  private resizeObserver?: ResizeObserver;
  private onChange: (value: AddressLocationValue) => void = () => {
    // Replaced by registerOnChange
  };
  private onTouched: () => void = () => {
    // Replaced by registerOnTouched
  };

  readonly mapContainer = viewChild.required<ElementRef<HTMLDivElement>>('mapContainer');

  readonly addressText = signal('');
  readonly suggestions = signal<GeosearchResult[]>([]);
  readonly isSearching = signal(false);
  readonly hasNoResults = signal(false);
  readonly error = signal<string | null>(null);

  readonly geocodeResult = output<NominatimResult>();

  constructor() {
    afterNextRender(() => {
      this.initMap();
      this.setupResizeObserver();
    });
  }

  ngOnDestroy(): void {
    clearTimeout(this.searchTimeout);
    clearTimeout(this.blurTimeout);
    this.resizeObserver?.disconnect();
    this.map?.remove();
  }

  writeValue(value: AddressLocationValue | null): void {
    this.addressText.set(value?.address ?? '');
    this.error.set(null);
    this.suggestions.set([]);
    this.hasNoResults.set(false);

    if (value?.lat != null && value?.lng != null) {
      if (this.map) {
        this.updateMarker(value.lat, value.lng);
      } else {
        this.pendingCenter = [value.lat, value.lng];
      }
    }
  }

  registerOnChange(fn: (value: AddressLocationValue) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  onAddressInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.addressText.set(value);
    this.error.set(null);
    this.hasNoResults.set(false);
    this.suggestions.set([]);
    this.onTouched();

    if (this.searchTimeout) {
      clearTimeout(this.searchTimeout);
    }

    if (!value || value.trim().length < MIN_QUERY_LENGTH) {
      this.isSearching.set(false);
      return;
    }

    this.isSearching.set(true);
    this.searchTimeout = setTimeout(() => {
      void this.search(value.trim());
    }, SEARCH_DEBOUNCE_MS);
  }

  onInputFocus(): void {
    this.onTouched();
  }

  onInputBlur(): void {
    this.blurTimeout = setTimeout(() => {
      this.suggestions.set([]);
      this.hasNoResults.set(false);
    }, BLUR_CLOSE_MS);
  }

  selectSuggestion(result: GeosearchResult): void {
    this.addressText.set(result.label);
    this.suggestions.set([]);
    this.hasNoResults.set(false);
    this.error.set(null);

    const lat = result.y;
    const lng = result.x;
    this.updateMarker(lat, lng);
    this.emitValue(result.label, lat, lng);
    this.geocodeResult.emit(result.raw);
  }

  private async search(query: string): Promise<void> {
    try {
      const results = (await this.provider.search({ query })) as GeosearchResult[];
      this.suggestions.set(results);
      this.hasNoResults.set(results.length === 0);
    } catch {
      this.error.set('Error al buscar la dirección. Intentá de nuevo.');
      this.suggestions.set([]);
      this.hasNoResults.set(false);
    } finally {
      this.isSearching.set(false);
    }
  }

  private initMap(): void {
    const container = this.mapContainer().nativeElement;
    this.map = L.map(container, { zoomControl: false }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(this.map);
    this.map.attributionControl.setPrefix(false);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(this.map);

    this.map.on('click', (event: L.LeafletMouseEvent) => {
      const { lat, lng } = event.latlng;
      this.updateMarker(lat, lng);
      void this.resolvePosition(lat, lng);
    });

    if (this.pendingCenter) {
      const latLng = L.latLng(this.pendingCenter);
      this.updateMarker(latLng.lat, latLng.lng);
      this.pendingCenter = undefined;
    }
  }

  private setupResizeObserver(): void {
    const container = this.mapContainer()?.nativeElement;
    if (!container || this.resizeObserver) return;

    this.resizeObserver = new ResizeObserver(() => {
      this.map?.invalidateSize();
    });
    this.resizeObserver.observe(container);
  }

  private updateMarker(lat: number, lng: number): void {
    if (!this.map) return;

    this.map.setView([lat, lng], MARKER_ZOOM);

    if (this.marker) {
      this.marker.setLatLng([lat, lng]);
      return;
    }

    this.marker = L.marker([lat, lng], { draggable: true, icon: this.markerIcon })
      .addTo(this.map)
      .on('dragend', (event: L.LeafletEvent) => {
        const movedMarker = event.target as L.Marker;
        const { lat: newLat, lng: newLng } = movedMarker.getLatLng();
        void this.resolvePosition(newLat, newLng);
      });
  }

  private async resolvePosition(lat: number, lng: number): Promise<void> {
    try {
      const url = `${this.provider.reverseUrl}?${this.provider.getParamString({
        lat,
        lon: lng,
        format: 'json',
        addressdetails: 1,
        'accept-language': 'es',
      })}`;

      const response = await fetch(url);
      if (!response.ok) throw new Error('reverse geocoding failed');

      const data = (await response.json()) as NominatimResult;
      const address = data.display_name ?? '';

      this.addressText.set(address);
      this.emitValue(address, lat, lng);
      if (data.address || address) {
        this.geocodeResult.emit(data);
      }
    } catch {
      this.error.set('No se encontró dirección para el punto. Completá los datos manualmente.');
      this.addressText.set('');
      this.emitValue('', lat, lng);
    }
  }

  private emitValue(address: string, lat: number, lng: number): void {
    this.onChange({ address, lat, lng });
  }
}
