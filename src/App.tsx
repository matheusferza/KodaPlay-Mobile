import {
  Album,
  Check,
  Clock3,
  Disc3,
  Edit3,
  FolderOpen,
  FolderPlus,
  Heart,
  ListMusic,
  Music2,
  Pause,
  Play,
  Plus,
  Repeat,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import kodaPlayMark from './assets/kodaplay-mark.svg'

type Track = {
  id: string
  title: string
  artist: string
  album: string
  fileName: string
  size: number
  duration: number
  favorite: boolean
  addedAt: number
  blob?: Blob
  sourceUri?: string
  mimeType?: string
  coverUri?: string
  cover?: Blob
}

type AndroidMediaItem = {
  id: string
  title: string
  artist: string
  album: string
  fileName: string
  size: number
  duration: number
  uri: string
  mimeType?: string
  coverUri?: string
}

type AndroidMediaLibraryPlugin = {
  scanLibrary: () => Promise<{ tracks: AndroidMediaItem[] }>
}

type Playlist = {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  cover?: Blob
}

type AlbumMeta = {
  name: string
  cover?: Blob
  coverUri?: string
}

type View = 'library' | 'albums' | 'playlists' | 'favorites' | 'recent'
type CoverCropTarget =
  | { kind: 'track' }
  | { kind: 'album-edit' }
  | { kind: 'playlist-edit' }
  | { kind: 'playlist-direct'; playlistId: string }

type PendingCoverCrop = {
  file: File
  url: string
  target: CoverCropTarget
}

const DB_NAME = 'kodaplay-db'
const DB_VERSION = 3
const TRACK_STORE = 'tracks'
const PLAYLIST_STORE = 'playlists'
const ALBUM_STORE = 'albums'
const MEDIA_ACCEPT =
  'audio/*,video/mp4,video/webm,video/ogg,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.mp4,.webm'
const MEDIA_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac', 'mp4', 'webm']
const AndroidMediaLibrary = registerPlugin<AndroidMediaLibraryPlugin>('AndroidMediaLibrary')

function openLibrary() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(TRACK_STORE)) {
        db.createObjectStore(TRACK_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(PLAYLIST_STORE)) {
        db.createObjectStore(PLAYLIST_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(ALBUM_STORE)) {
        db.createObjectStore(ALBUM_STORE, { keyPath: 'name' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function readStore<T>(storeName: string) {
  const db = await openLibrary()

  return new Promise<T[]>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).getAll()

    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error)
    transaction.oncomplete = () => db.close()
    transaction.onerror = () => {
      db.close()
      reject(transaction.error)
    }
  })
}

async function writeStore<T>(storeName: string, item: T) {
  const db = await openLibrary()

  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).put(item)
    transaction.oncomplete = () => {
      db.close()
      resolve()
    }
    transaction.onerror = () => {
      db.close()
      reject(transaction.error)
    }
  })
}

async function deleteFromStore(storeName: string, id: string) {
  const db = await openLibrary()

  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, 'readwrite')
    transaction.objectStore(storeName).delete(id)
    transaction.oncomplete = () => {
      db.close()
      resolve()
    }
    transaction.onerror = () => {
      db.close()
      reject(transaction.error)
    }
  })
}

function readTracks() {
  return readStore<Track>(TRACK_STORE)
}

function readPlaylists() {
  return readStore<Playlist>(PLAYLIST_STORE)
}

function readAlbumMetas() {
  return readStore<AlbumMeta>(ALBUM_STORE)
}

function saveTrack(track: Track) {
  return writeStore(TRACK_STORE, track)
}

function savePlaylist(playlist: Playlist) {
  return writeStore(PLAYLIST_STORE, playlist)
}

function saveAlbumMeta(album: AlbumMeta) {
  return writeStore(ALBUM_STORE, album)
}

function deleteTrack(id: string) {
  return deleteFromStore(TRACK_STORE, id)
}

function deletePlaylist(id: string) {
  return deleteFromStore(PLAYLIST_STORE, id)
}

function deleteAlbumMeta(name: string) {
  return deleteFromStore(ALBUM_STORE, name)
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds)) return '0:00'
  const minutes = Math.floor(seconds / 60)
  const rest = Math.floor(seconds % 60)
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

function cleanTitle(fileName: string) {
  return fileName.replace(/\.[^/.]+$/, '').replaceAll('_', ' ')
}

function parseFileName(fileName: string, folderAlbum?: string) {
  const cleanName = cleanTitle(fileName)
  const parts = cleanName
    .split(' - ')
    .map((part) => part.trim())
    .filter(Boolean)

  if (parts.length >= 3) {
    return {
      artist: parts[0],
      album: parts[1],
      title: parts.slice(2).join(' - '),
    }
  }

  if (parts.length === 2) {
    return {
      artist: parts[0],
      album: folderAlbum || 'Singles locais',
      title: parts[1],
    }
  }

  return {
    artist: 'Artista local',
    album: folderAlbum || 'Biblioteca pessoal',
    title: cleanName,
  }
}

function getFolderAlbum(file: File) {
  const path = 'webkitRelativePath' in file ? String(file.webkitRelativePath) : ''
  const parts = path.split('/').filter(Boolean)
  if (parts.length < 2) return undefined
  return parts[parts.length - 2]
}

function isPlayableMediaFile(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  return file.type.startsWith('audio/') || MEDIA_EXTENSIONS.includes(extension)
}

function CoverImage({
  blob,
  uri,
  fallback,
  className,
}: {
  blob?: Blob
  uri?: string
  fallback: string
  className: string
}) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }

    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  const source = url ?? (uri ? Capacitor.convertFileSrc(uri) : null)

  if (source) {
    return <img className={className} src={source} alt="" />
  }

  return <span className={className}>{fallback}</span>
}

function getAudioDuration(file: File) {
  return new Promise<number>((resolve) => {
    const audio = document.createElement('audio')
    const url = URL.createObjectURL(file)

    audio.preload = 'metadata'
    audio.onloadedmetadata = () => {
      URL.revokeObjectURL(url)
      resolve(audio.duration || 0)
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      resolve(0)
    }
    audio.src = url
  })
}

function cropImageToCover(file: File, positionX: number, positionY: number, zoom: number) {
  return new Promise<Blob>((resolve, reject) => {
    const image = new Image()
    const url = URL.createObjectURL(file)

    image.onload = () => {
      URL.revokeObjectURL(url)

      const canvas = document.createElement('canvas')
      const outputSize = 640
      const sourceSize = Math.min(image.naturalWidth, image.naturalHeight) / zoom
      const sourceX = (image.naturalWidth - sourceSize) * (positionX / 100)
      const sourceY = (image.naturalHeight - sourceSize) * (positionY / 100)
      const context = canvas.getContext('2d')

      canvas.width = outputSize
      canvas.height = outputSize

      if (!context) {
        reject(new Error('Nao foi possivel preparar a capa.'))
        return
      }

      context.drawImage(image, sourceX, sourceY, sourceSize, sourceSize, 0, 0, outputSize, outputSize)
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob)
          else reject(new Error('Nao foi possivel salvar a capa.'))
        },
        'image/jpeg',
        0.9,
      )
    }

    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Nao foi possivel abrir essa imagem.'))
    }

    image.src = url
  })
}

export default function App() {
  const audioRef = useRef<HTMLAudioElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const [tracks, setTracks] = useState<Track[]>([])
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [albumMetas, setAlbumMetas] = useState<AlbumMeta[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>('library')
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null)
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null)
  const [isAddingToPlaylist, setIsAddingToPlaylist] = useState(false)
  const [isCreatingPlaylist, setIsCreatingPlaylist] = useState(false)
  const [playlistName, setPlaylistName] = useState('')
  const [editingTrack, setEditingTrack] = useState<Track | null>(null)
  const [editingPlaylist, setEditingPlaylist] = useState<Playlist | null>(null)
  const [editingAlbum, setEditingAlbum] = useState<AlbumMeta | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [editArtist, setEditArtist] = useState('')
  const [editAlbum, setEditAlbum] = useState('')
  const [editCover, setEditCover] = useState<Blob | undefined>(undefined)
  const [editPlaylistName, setEditPlaylistName] = useState('')
  const [editPlaylistCover, setEditPlaylistCover] = useState<Blob | undefined>(undefined)
  const [editAlbumName, setEditAlbumName] = useState('')
  const [editAlbumCover, setEditAlbumCover] = useState<Blob | undefined>(undefined)
  const [pendingCoverCrop, setPendingCoverCrop] = useState<PendingCoverCrop | null>(null)
  const [cropPositionX, setCropPositionX] = useState(50)
  const [cropPositionY, setCropPositionY] = useState(50)
  const [cropZoom, setCropZoom] = useState(1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isImporting, setIsImporting] = useState(false)
  const [isScanningDevice, setIsScanningDevice] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [volume, setVolume] = useState(0.82)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState(false)

  useEffect(() => {
    Promise.all([readTracks(), readPlaylists(), readAlbumMetas()]).then(
      ([storedTracks, storedPlaylists, storedAlbumMetas]) => {
        const orderedTracks = storedTracks.sort((a, b) => b.addedAt - a.addedAt)
        const orderedPlaylists = storedPlaylists.sort((a, b) => b.createdAt - a.createdAt)
        setTracks(orderedTracks)
        setPlaylists(orderedPlaylists)
        setAlbumMetas(storedAlbumMetas)
        setActiveId(orderedTracks[0]?.id ?? null)
      },
    )
  }, [])

  const activeTrack = tracks.find((track) => track.id === activeId) ?? null
  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null

  const albums = useMemo(() => {
    const albumMap = new Map<string, Track[]>()
    const metaMap = new Map(albumMetas.map((album) => [album.name, album]))

    for (const track of tracks) {
      const albumName = track.album || 'Sem album'
      albumMap.set(albumName, [...(albumMap.get(albumName) ?? []), track])
    }

    return Array.from(albumMap.entries())
      .map(([name, albumTracks]) => ({
        name,
        tracks: albumTracks,
        cover: metaMap.get(name)?.cover ?? albumTracks.find((track) => track.cover)?.cover,
        coverUri: metaMap.get(name)?.coverUri ?? albumTracks.find((track) => track.coverUri)?.coverUri,
        duration: albumTracks.reduce((total, track) => total + track.duration, 0),
        latest: Math.max(...albumTracks.map((track) => track.addedAt)),
      }))
      .sort((a, b) => b.latest - a.latest)
  }, [albumMetas, tracks])

  const visibleTracks = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const selectedPlaylistIds = new Set(selectedPlaylist?.trackIds ?? [])

    return tracks
      .filter((track) => {
        if (view === 'favorites') return track.favorite
        if (view === 'recent') return Date.now() - track.addedAt < 1000 * 60 * 60 * 24 * 14
        if (view === 'albums') return selectedAlbum ? track.album === selectedAlbum : false
        if (view === 'playlists') return selectedPlaylistIds.has(track.id)
        return true
      })
      .filter((track) => {
        if (!normalizedQuery) return true
        return `${track.title} ${track.artist} ${track.album} ${track.fileName}`
          .toLowerCase()
          .includes(normalizedQuery)
      })
      .sort((a, b) => {
        if (view !== 'playlists' || !selectedPlaylist) return 0
        return selectedPlaylist.trackIds.indexOf(a.id) - selectedPlaylist.trackIds.indexOf(b.id)
      })
  }, [query, selectedAlbum, selectedPlaylist, tracks, view])

  const addableTracks = useMemo(() => {
    if (!selectedPlaylist) return []
    const selectedIds = new Set(selectedPlaylist.trackIds)
    const normalizedQuery = query.trim().toLowerCase()

    return tracks
      .filter((track) => !selectedIds.has(track.id))
      .filter((track) => {
        if (!normalizedQuery) return true
        return `${track.title} ${track.artist} ${track.album} ${track.fileName}`
          .toLowerCase()
          .includes(normalizedQuery)
      })
  }, [query, selectedPlaylist, tracks])

  const selectedPlaylistDuration = visibleTracks.reduce((total, track) => total + track.duration, 0)

  const pageTitle =
    view === 'albums'
      ? selectedAlbum ?? 'Albuns'
      : view === 'playlists'
        ? isAddingToPlaylist && selectedPlaylist
          ? `Adicionar em ${selectedPlaylist.name}`
          : selectedPlaylist?.name ?? 'Playlists'
        : view === 'favorites'
          ? 'Favoritas'
          : view === 'recent'
            ? 'Recentes'
            : 'Biblioteca'

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !activeTrack) return

    const url = activeTrack.blob
      ? URL.createObjectURL(activeTrack.blob)
      : activeTrack.sourceUri
        ? Capacitor.convertFileSrc(activeTrack.sourceUri)
        : ''
    if (!url) return

    audio.src = url
    audio.volume = volume
    setCurrentTime(0)

    if (isPlaying) {
      audio.play().catch(() => setIsPlaying(false))
    }

    return () => {
      if (activeTrack.blob) URL.revokeObjectURL(url)
    }
  }, [activeTrack])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  function changeView(nextView: View) {
    setView(nextView)
    setSelectedAlbum(null)
    setIsAddingToPlaylist(false)
    if (nextView === 'playlists') {
      setSelectedPlaylistId(null)
    }
  }

  async function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).filter(isPlayableMediaFile)
    if (!files.length) return

    setIsImporting(true)
    const importedTracks: Track[] = []

    for (const file of files) {
      const duration = await getAudioDuration(file)
      const metadata = parseFileName(file.name, getFolderAlbum(file))
      const track: Track = {
        id: crypto.randomUUID(),
        title: metadata.title,
        artist: metadata.artist,
        album: metadata.album,
        fileName: file.name,
        size: file.size,
        duration,
        favorite: false,
        addedAt: Date.now(),
        blob: file,
      }

      await saveTrack(track)
      importedTracks.push(track)
    }

    setTracks((currentTracks) => [...importedTracks, ...currentTracks])
    setActiveId((currentId) => currentId ?? importedTracks[0]?.id ?? null)
    setIsImporting(false)
    event.target.value = ''
  }

  async function scanDeviceLibrary() {
    if (!Capacitor.isNativePlatform()) {
      folderInputRef.current?.click()
      return
    }

    setIsScanningDevice(true)

    try {
      const result = await AndroidMediaLibrary.scanLibrary()
      const existingTracksByUri = new Map(
        tracks.filter((track) => track.sourceUri).map((track) => [track.sourceUri, track]),
      )
      const importedTracks = result.tracks
        .filter((track) => !existingTracksByUri.has(track.uri))
        .map<Track>((track) => ({
          id: `android-${track.id}`,
          title: track.title,
          artist: track.artist,
          album: track.album,
          fileName: track.fileName,
          size: track.size,
          duration: track.duration / 1000,
          favorite: false,
          addedAt: Date.now(),
          sourceUri: track.uri,
          mimeType: track.mimeType,
          coverUri: track.coverUri,
        }))
      const refreshedTracks = result.tracks.reduce<Track[]>((updatedTracks, track) => {
          const existingTrack = existingTracksByUri.get(track.uri)
          if (!existingTrack || existingTrack.coverUri || !track.coverUri) return updatedTracks
          updatedTracks.push({ ...existingTrack, coverUri: track.coverUri })
          return updatedTracks
        }, [])

      await Promise.all([...importedTracks, ...refreshedTracks].map(saveTrack))
      setTracks((currentTracks) => [
        ...importedTracks,
        ...currentTracks.map((track) =>
          refreshedTracks.find((updatedTrack) => updatedTrack.id === track.id) ?? track,
        ),
      ])
      setActiveId((currentId) => currentId ?? importedTracks[0]?.id ?? null)
    } finally {
      setIsScanningDevice(false)
    }
  }

  function openTrackEditor(track: Track) {
    setEditingTrack(track)
    setEditTitle(track.title)
    setEditArtist(track.artist)
    setEditAlbum(track.album)
    setEditCover(track.cover)
  }

  function openPlaylistEditor(playlist: Playlist) {
    setEditingPlaylist(playlist)
    setEditPlaylistName(playlist.name)
    setEditPlaylistCover(playlist.cover)
  }

  function openAlbumEditor(album: AlbumMeta) {
    setEditingAlbum(album)
    setEditAlbumName(album.name)
    setEditAlbumCover(album.cover)
  }

  function openCoverCrop(file: File | undefined, target: CoverCropTarget) {
    if (!file || !file.type.startsWith('image/')) return

    if (pendingCoverCrop) {
      URL.revokeObjectURL(pendingCoverCrop.url)
    }

    setPendingCoverCrop({
      file,
      url: URL.createObjectURL(file),
      target,
    })
    setCropPositionX(50)
    setCropPositionY(50)
    setCropZoom(1)
  }

  function closeCoverCrop() {
    if (pendingCoverCrop) {
      URL.revokeObjectURL(pendingCoverCrop.url)
    }
    setPendingCoverCrop(null)
  }

  async function confirmCoverCrop() {
    if (!pendingCoverCrop) return

    const cropRequest = pendingCoverCrop
    const croppedCover = await cropImageToCover(
      cropRequest.file,
      cropPositionX,
      cropPositionY,
      cropZoom,
    )

    if (cropRequest.target.kind === 'track') {
      setEditCover(croppedCover)
    }

    if (cropRequest.target.kind === 'album-edit') {
      setEditAlbumCover(croppedCover)
    }

    if (cropRequest.target.kind === 'playlist-edit') {
      setEditPlaylistCover(croppedCover)
    }

    if (cropRequest.target.kind === 'playlist-direct') {
      const { playlistId } = cropRequest.target
      const playlist = playlists.find((item) => item.id === playlistId)
      if (playlist) {
        const updatedPlaylist = { ...playlist, cover: croppedCover }

        await savePlaylist(updatedPlaylist)
        setPlaylists((currentPlaylists) =>
          currentPlaylists.map((item) => (item.id === updatedPlaylist.id ? updatedPlaylist : item)),
        )
      }
    }

    closeCoverCrop()
  }

  async function saveTrackEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingTrack) return

    const updatedTrack: Track = {
      ...editingTrack,
      title: editTitle.trim() || editingTrack.title,
      artist: editArtist.trim() || 'Artista local',
      album: editAlbum.trim() || 'Biblioteca pessoal',
      cover: editCover,
    }

    await saveTrack(updatedTrack)
    setTracks((currentTracks) =>
      currentTracks.map((track) => (track.id === updatedTrack.id ? updatedTrack : track)),
    )
    setEditingTrack(null)
  }

  async function savePlaylistEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingPlaylist) return

    const updatedPlaylist: Playlist = {
      ...editingPlaylist,
      name: editPlaylistName.trim() || editingPlaylist.name,
      cover: editPlaylistCover,
    }

    await savePlaylist(updatedPlaylist)
    setPlaylists((currentPlaylists) =>
      currentPlaylists.map((playlist) =>
        playlist.id === updatedPlaylist.id ? updatedPlaylist : playlist,
      ),
    )
    setEditingPlaylist(null)
  }

  async function saveAlbumEdits(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editingAlbum) return

    const oldName = editingAlbum.name
    const nextName = editAlbumName.trim() || oldName
    const updatedAlbum: AlbumMeta = {
      name: nextName,
      cover: editAlbumCover,
    }
    const updatedTracks = tracks.map((track) =>
      track.album === oldName ? { ...track, album: nextName } : track,
    )

    await Promise.all(updatedTracks.filter((track) => track.album === nextName).map(saveTrack))
    if (oldName !== nextName) await deleteAlbumMeta(oldName)
    await saveAlbumMeta(updatedAlbum)

    setTracks(updatedTracks)
    setAlbumMetas((currentAlbums) => [
      updatedAlbum,
      ...currentAlbums.filter((album) => album.name !== oldName && album.name !== nextName),
    ])
    if (selectedAlbum === oldName) setSelectedAlbum(nextName)
    setEditingAlbum(null)
  }

  async function createPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = playlistName.trim()
    if (!name) return

    const playlist: Playlist = {
      id: crypto.randomUUID(),
      name,
      trackIds: [],
      createdAt: Date.now(),
    }

    await savePlaylist(playlist)
    setPlaylists((currentPlaylists) => [playlist, ...currentPlaylists])
    setSelectedPlaylistId(playlist.id)
    setPlaylistName('')
    setIsCreatingPlaylist(false)
    setView('playlists')
  }

  async function removePlaylist(playlist: Playlist) {
    await deletePlaylist(playlist.id)
    setPlaylists((currentPlaylists) => currentPlaylists.filter((item) => item.id !== playlist.id))
    if (selectedPlaylistId === playlist.id) {
      setSelectedPlaylistId(null)
      setIsAddingToPlaylist(false)
    }
  }

  async function removeAlbum(album: AlbumMeta) {
    const albumTracks = tracks.filter((track) => track.album === album.name)
    if (!albumTracks.length) return

    const albumTrackIds = new Set(albumTracks.map((track) => track.id))
    const updatedPlaylists = playlists.map((playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.filter((trackId) => !albumTrackIds.has(trackId)),
    }))
    const remainingTracks = tracks.filter((track) => !albumTrackIds.has(track.id))
    const nextActiveTrack = remainingTracks.find((track) => track.id !== activeId) ?? remainingTracks[0]

    await Promise.all([
      ...albumTracks.map((track) => deleteTrack(track.id)),
      ...updatedPlaylists.map(savePlaylist),
      deleteAlbumMeta(album.name),
    ])

    setTracks(remainingTracks)
    setPlaylists(updatedPlaylists)
    setAlbumMetas((currentAlbums) => currentAlbums.filter((item) => item.name !== album.name))
    if (selectedAlbum === album.name) setSelectedAlbum(null)
    if (albumTrackIds.has(activeId ?? '')) {
      setActiveId(nextActiveTrack?.id ?? null)
      setIsPlaying(Boolean(nextActiveTrack))
    }
  }

  async function addTrackToPlaylist(track: Track, playlist = selectedPlaylist) {
    if (!playlist || playlist.trackIds.includes(track.id)) return
    const updatedPlaylist = { ...playlist, trackIds: [...playlist.trackIds, track.id] }

    await savePlaylist(updatedPlaylist)
    setPlaylists((currentPlaylists) =>
      currentPlaylists.map((item) => (item.id === updatedPlaylist.id ? updatedPlaylist : item)),
    )
  }

  async function removeTrackFromPlaylist(track: Track, playlist = selectedPlaylist) {
    if (!playlist || !playlist.trackIds.includes(track.id)) return
    const updatedPlaylist = {
      ...playlist,
      trackIds: playlist.trackIds.filter((trackId) => trackId !== track.id),
    }

    await savePlaylist(updatedPlaylist)
    setPlaylists((currentPlaylists) =>
      currentPlaylists.map((item) => (item.id === updatedPlaylist.id ? updatedPlaylist : item)),
    )
  }

  function selectTrack(id: string) {
    setActiveId(id)
    setIsPlaying(true)
  }

  function playPause() {
    const audio = audioRef.current
    if (!audio || !activeTrack) return

    if (isPlaying) {
      audio.pause()
      setIsPlaying(false)
      return
    }

    audio.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false))
  }

  function moveTrack(direction: 1 | -1) {
    if (!visibleTracks.length || !activeTrack) return

    if (shuffle) {
      const nextTrack = visibleTracks[Math.floor(Math.random() * visibleTracks.length)]
      setActiveId(nextTrack.id)
      setIsPlaying(true)
      return
    }

    const currentIndex = visibleTracks.findIndex((track) => track.id === activeTrack.id)
    const nextIndex = (currentIndex + direction + visibleTracks.length) % visibleTracks.length
    setActiveId(visibleTracks[nextIndex].id)
    setIsPlaying(true)
  }

  async function toggleFavorite(track: Track) {
    const updatedTrack = { ...track, favorite: !track.favorite }
    await saveTrack(updatedTrack)
    setTracks((currentTracks) =>
      currentTracks.map((item) => (item.id === updatedTrack.id ? updatedTrack : item)),
    )
  }

  async function removeTrack(track: Track) {
    await deleteTrack(track.id)
    const updatedPlaylists = playlists.map((playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.filter((trackId) => trackId !== track.id),
    }))
    await Promise.all(
      updatedPlaylists
        .filter((playlist, index) => playlist.trackIds.length !== playlists[index].trackIds.length)
        .map(savePlaylist),
    )

    setPlaylists(updatedPlaylists)
    setTracks((currentTracks) => currentTracks.filter((item) => item.id !== track.id))
    if (activeId === track.id) {
      const nextTrack = tracks.find((item) => item.id !== track.id)
      setActiveId(nextTrack?.id ?? null)
      setIsPlaying(Boolean(nextTrack))
    }
  }

  function handleEnded() {
    if (repeat && audioRef.current) {
      audioRef.current.currentTime = 0
      audioRef.current.play().catch(() => setIsPlaying(false))
      return
    }

    moveTrack(1)
  }

  function renderTrackRows(rows: Track[], mode: 'library' | 'playlist' | 'addable' = 'library') {
    return rows.map((track) => {
      const alreadyInPlaylist = Boolean(selectedPlaylist?.trackIds.includes(track.id))

      return (
        <button
          key={`${mode}-${track.id}`}
          className={`track-row ${track.id === activeId ? 'selected' : ''}`}
          onDoubleClick={() => selectTrack(track.id)}
          onClick={() => setActiveId(track.id)}
        >
          <span className="track-main">
            <CoverImage
              blob={track.cover}
              uri={track.coverUri}
              className="cover"
              fallback={track.title.slice(0, 1).toUpperCase()}
            />
            <span>
              <strong>{track.title}</strong>
              <small>
                {track.artist} - {track.fileName}
              </small>
            </span>
          </span>
          <span>{track.album}</span>
          <span>{formatTime(track.duration)}</span>
          <span className="row-actions">
            {mode === 'playlist' ? (
              <span
                role="button"
                tabIndex={0}
                className="icon-button danger-button"
                title="Remover da playlist"
                onClick={(event) => {
                  event.stopPropagation()
                  void removeTrackFromPlaylist(track)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void removeTrackFromPlaylist(track)
                }}
              >
                <X size={17} />
              </span>
            ) : mode === 'addable' ? (
              selectedPlaylist && (
                <span
                  role="button"
                  tabIndex={0}
                  className={alreadyInPlaylist ? 'icon-button active' : 'icon-button'}
                  title={alreadyInPlaylist ? 'Ja esta na playlist' : `Adicionar em ${selectedPlaylist.name}`}
                  onClick={(event) => {
                    event.stopPropagation()
                    void addTrackToPlaylist(track)
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void addTrackToPlaylist(track)
                  }}
                >
                  {alreadyInPlaylist ? <Check size={17} /> : <Plus size={17} />}
                </span>
              )
            ) : (
              null
            )}
            <span
              role="button"
              tabIndex={0}
              className="icon-button edit-button"
              title="Editar informacoes"
              onClick={(event) => {
                event.stopPropagation()
                openTrackEditor(track)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') openTrackEditor(track)
              }}
            >
              <Edit3 size={17} />
            </span>
            <span
              role="button"
              tabIndex={0}
              className={track.favorite ? 'icon-button liked' : 'icon-button'}
              title="Favoritar"
              onClick={(event) => {
                event.stopPropagation()
                void toggleFavorite(track)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void toggleFavorite(track)
              }}
            >
              <Heart size={17} />
            </span>
            <span
              role="button"
              tabIndex={0}
              className="icon-button danger-button"
              title="Remover da biblioteca"
              onClick={(event) => {
                event.stopPropagation()
                void removeTrack(track)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void removeTrack(track)
              }}
            >
              <Trash2 size={17} />
            </span>
          </span>
        </button>
      )
    })
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">
            <img src={kodaPlayMark} alt="" />
          </span>
          <div>
            <strong>KodaPlay</strong>
            <small>Player local</small>
          </div>
        </div>

        <nav className="nav-list" aria-label="Biblioteca">
          <button className={view === 'library' ? 'active' : ''} onClick={() => changeView('library')}>
            <ListMusic size={18} /> Biblioteca
          </button>
          <button className={view === 'albums' ? 'active' : ''} onClick={() => changeView('albums')}>
            <Album size={18} /> Albuns
          </button>
          <button className={view === 'playlists' ? 'active' : ''} onClick={() => changeView('playlists')}>
            <Music2 size={18} /> Playlists
          </button>
          <button className={view === 'favorites' ? 'active' : ''} onClick={() => changeView('favorites')}>
            <Heart size={18} /> Favoritas
          </button>
          <button className={view === 'recent' ? 'active' : ''} onClick={() => changeView('recent')}>
            <Clock3 size={18} /> Recentes
          </button>
        </nav>

        <p className="sidebar-note">{tracks.length} musicas locais</p>
      </aside>

      <section className="content">
        <header className="topbar">
          <div>
            <p className="eyebrow">Biblioteca pessoal offline</p>
            <h1>{pageTitle}</h1>
          </div>
          {view === 'library' && (
            <div className="topbar-actions">
              <button className="import-button" onClick={() => fileInputRef.current?.click()}>
                <Upload size={18} /> {isImporting ? 'Importando...' : 'Adicionar musicas'}
              </button>
              <button className="folder-button" onClick={() => void scanDeviceLibrary()}>
                <FolderOpen size={18} /> {isScanningDevice ? 'Lendo...' : 'Biblioteca'}
              </button>
            </div>
          )}
          <input
            ref={fileInputRef}
            className="hidden-input"
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            onChange={handleFiles}
          />
          <input
            ref={folderInputRef}
            className="hidden-input"
            type="file"
            accept={MEDIA_ACCEPT}
            multiple
            onChange={handleFiles}
            {...{ webkitdirectory: '', directory: '' }}
          />
        </header>

        <div className="toolbar">
          <label className="search">
            <Search size={18} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar musicas, artistas ou albuns"
            />
            {query && (
              <button aria-label="Limpar busca" onClick={() => setQuery('')}>
                <X size={16} />
              </button>
            )}
          </label>
        </div>

        <section className="library-panel">
          {view === 'playlists' && !selectedPlaylist ? (
            <>
              <div className="playlist-panel-head inside-panel">
                <div>
                  <strong>Suas playlists</strong>
                  <small>Entre em uma playlist para ver e adicionar musicas.</small>
                </div>
                <div className="playlist-create-wrap">
                  <button
                    className="playlist-create-toggle"
                    onClick={() => setIsCreatingPlaylist((currentValue) => !currentValue)}
                  >
                    <FolderPlus size={17} /> Criar playlist
                  </button>
                  {isCreatingPlaylist && (
                    <form className="playlist-create" onSubmit={createPlaylist}>
                      <input
                        autoFocus
                        value={playlistName}
                        onChange={(event) => setPlaylistName(event.target.value)}
                        placeholder="Nome da playlist"
                      />
                      <button>
                        <Check size={17} /> Criar
                      </button>
                      <button
                        type="button"
                        className="playlist-create-cancel"
                        aria-label="Cancelar criacao"
                        onClick={() => {
                          setPlaylistName('')
                          setIsCreatingPlaylist(false)
                        }}
                      >
                        <X size={17} />
                      </button>
                    </form>
                  )}
                </div>
              </div>

              {playlists.length ? (
                <div className="album-grid">
                  {playlists.map((playlist) => (
                    <button
                      key={playlist.id}
                      className="album-card playlist-entry-card"
                      onClick={() => {
                        setSelectedPlaylistId(playlist.id)
                        setIsAddingToPlaylist(false)
                      }}
                    >
                      <CoverImage blob={playlist.cover} className="album-cover playlist-cover" fallback="P" />
                      <span className="playlist-card-footer">
                        <span>
                          <strong>{playlist.name}</strong>
                          <small>{playlist.trackIds.length} faixas</small>
                        </span>
                        <span className="playlist-card-actions">
                          <span
                            role="button"
                            tabIndex={0}
                            className="mini-icon-button edit-button"
                            title="Editar playlist"
                            onClick={(event) => {
                              event.stopPropagation()
                              openPlaylistEditor(playlist)
                            }}
                            onKeyDown={(event) => {
                              event.stopPropagation()
                              if (event.key === 'Enter') openPlaylistEditor(playlist)
                            }}
                          >
                            <Edit3 size={15} />
                          </span>
                          <span
                            role="button"
                            tabIndex={0}
                            className="mini-icon-button danger-button"
                            title="Excluir playlist"
                            onClick={(event) => {
                              event.stopPropagation()
                              void removePlaylist(playlist)
                            }}
                            onKeyDown={(event) => {
                              event.stopPropagation()
                              if (event.key === 'Enter') void removePlaylist(playlist)
                            }}
                          >
                            <Trash2 size={15} />
                          </span>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty-state compact-empty">
                  <Music2 size={42} />
                  <h2>Nenhuma playlist ainda</h2>
                  <p>Crie uma playlist para montar uma selecao propria.</p>
                </div>
              )}
            </>
          ) : view === 'albums' && !selectedAlbum ? (
            albums.length ? (
              <div className="album-grid">
                {albums.map((album) => (
                  <button key={album.name} className="album-card" onClick={() => setSelectedAlbum(album.name)}>
                    <CoverImage
                      blob={album.cover}
                      uri={album.coverUri}
                      className="album-cover playlist-cover"
                      fallback={album.name.slice(0, 1).toUpperCase()}
                    />
                    <span className="playlist-card-footer">
                      <span>
                        <strong>{album.name}</strong>
                        <small>
                          {album.tracks.length} faixas - {formatTime(album.duration)}
                        </small>
                      </span>
                      <span className="playlist-card-actions">
                        <span
                          role="button"
                          tabIndex={0}
                          className="mini-icon-button edit-button"
                          title="Editar album"
                          onClick={(event) => {
                            event.stopPropagation()
                            openAlbumEditor({ name: album.name, cover: album.cover, coverUri: album.coverUri })
                          }}
                          onKeyDown={(event) => {
                            event.stopPropagation()
                            if (event.key === 'Enter') {
                              openAlbumEditor({ name: album.name, cover: album.cover, coverUri: album.coverUri })
                            }
                          }}
                        >
                          <Edit3 size={15} />
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          className="mini-icon-button danger-button"
                          title="Excluir album"
                          onClick={(event) => {
                            event.stopPropagation()
                            void removeAlbum({ name: album.name, cover: album.cover, coverUri: album.coverUri })
                          }}
                          onKeyDown={(event) => {
                            event.stopPropagation()
                            if (event.key === 'Enter') {
                              void removeAlbum({ name: album.name, cover: album.cover, coverUri: album.coverUri })
                            }
                          }}
                        >
                          <Trash2 size={15} />
                        </span>
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <Album size={42} />
                <h2>Nenhum album encontrado</h2>
                <p>Adicione musicas para o KodaPlay organizar a biblioteca por album automaticamente.</p>
                <button onClick={() => fileInputRef.current?.click()}>
                  <Upload size={18} /> Escolher arquivos
                </button>
              </div>
            )
          ) : (
            <>
              {(view === 'albums' && selectedAlbum) || (view === 'playlists' && selectedPlaylist) ? (
                <div className="context-bar">
                  {view === 'albums' ? (
                    <button onClick={() => setSelectedAlbum(null)}>
                      <Album size={17} /> Ver todos os albuns
                    </button>
                  ) : selectedPlaylist ? (
                    <>
                      <button
                        onClick={() => {
                          if (isAddingToPlaylist) {
                            setIsAddingToPlaylist(false)
                            return
                          }
                          setSelectedPlaylistId(null)
                        }}
                      >
                        <Music2 size={17} /> {isAddingToPlaylist ? 'Voltar para playlist' : 'Ver playlists'}
                      </button>
                      {!isAddingToPlaylist && (
                        <>
                          <button onClick={() => setIsAddingToPlaylist(true)}>
                            <Plus size={17} /> Adicionar faixas
                          </button>
                          <label className="cover-upload">
                            <Upload size={16} /> Capa
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(event) => {
                                openCoverCrop(event.target.files?.[0], {
                                  kind: 'playlist-direct',
                                  playlistId: selectedPlaylist.id,
                                })
                                event.target.value = ''
                              }}
                            />
                          </label>
                          <span>
                            {visibleTracks.length} faixas - {formatTime(selectedPlaylistDuration)}
                          </span>
                        </>
                      )}
                    </>
                  ) : null}
                </div>
              ) : null}

              <>
                  {view === 'playlists' && isAddingToPlaylist ? (
                    <>
                      <div className="table-head">
                        <span>Musica</span>
                        <span>Album</span>
                        <span>Duracao</span>
                        <span>Acoes</span>
                      </div>
                      <div className="track-list">
                        {addableTracks.length ? renderTrackRows(addableTracks, 'addable') : (
                          <div className="empty-state compact-empty">
                            <Check size={42} />
                            <h2>Todas ja foram adicionadas</h2>
                            <p>Essa playlist ja tem todas as musicas da biblioteca.</p>
                          </div>
                        )}
                      </div>
                    </>
                  ) : visibleTracks.length ? (
                    <>
                      <div className="table-head">
                        <span>Musica</span>
                        <span>Album</span>
                        <span>Duracao</span>
                        <span>Acoes</span>
                      </div>
                      <div className="track-list">
                        {renderTrackRows(visibleTracks, view === 'playlists' ? 'playlist' : 'library')}
                      </div>
                    </>
                  ) : (
                    <div className="empty-state">
                      <Disc3 size={42} />
                      <h2>
                        {view === 'playlists'
                          ? 'Essa playlist ainda esta vazia'
                          : 'Nenhuma musica por aqui ainda'}
                      </h2>
                      <p>
                        {view === 'playlists'
                          ? 'Use o botao Adicionar faixas para escolher musicas da biblioteca.'
                          : 'Adicione musicas e midias compativeis do seu dispositivo para criar sua biblioteca local.'}
                      </p>
                      {view !== 'playlists' && (
                        <button onClick={() => fileInputRef.current?.click()}>
                          <Upload size={18} /> Escolher arquivos
                        </button>
                      )}
                    </div>
                  )}

                </>
            </>
          )}
        </section>
      </section>

      {editingTrack && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Editar musica">
          <form className="edit-modal" onSubmit={saveTrackEdits}>
            <div className="modal-head">
              <strong>Editar musica</strong>
              <button type="button" onClick={() => setEditingTrack(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>
            <label>
              Titulo
              <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
            </label>
            <label>
              Artista
              <input value={editArtist} onChange={(event) => setEditArtist(event.target.value)} />
            </label>
            <label>
              Album
              <input value={editAlbum} onChange={(event) => setEditAlbum(event.target.value)} />
            </label>
            <label>
              Capa
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  openCoverCrop(event.target.files?.[0], { kind: 'track' })
                  event.target.value = ''
                }}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={() => setEditingTrack(null)}>
                Cancelar
              </button>
              <button>
                <Check size={17} /> Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {editingPlaylist && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Editar playlist">
          <form className="edit-modal" onSubmit={savePlaylistEdits}>
            <div className="modal-head">
              <strong>Editar playlist</strong>
              <button type="button" onClick={() => setEditingPlaylist(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>
            <label>
              Nome
              <input
                value={editPlaylistName}
                onChange={(event) => setEditPlaylistName(event.target.value)}
              />
            </label>
            <label>
              Capa
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  openCoverCrop(event.target.files?.[0], { kind: 'playlist-edit' })
                  event.target.value = ''
                }}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={() => setEditingPlaylist(null)}>
                Cancelar
              </button>
              <button>
                <Check size={17} /> Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {editingAlbum && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Editar album">
          <form className="edit-modal" onSubmit={saveAlbumEdits}>
            <div className="modal-head">
              <strong>Editar album</strong>
              <button type="button" onClick={() => setEditingAlbum(null)} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>
            <label>
              Nome
              <input value={editAlbumName} onChange={(event) => setEditAlbumName(event.target.value)} />
            </label>
            <label>
              Capa
              <input
                type="file"
                accept="image/*"
                onChange={(event) => {
                  openCoverCrop(event.target.files?.[0], { kind: 'album-edit' })
                  event.target.value = ''
                }}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={() => setEditingAlbum(null)}>
                Cancelar
              </button>
              <button>
                <Check size={17} /> Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {pendingCoverCrop && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Recortar capa">
          <div className="edit-modal crop-modal">
            <div className="modal-head">
              <strong>Ajustar capa</strong>
              <button type="button" onClick={closeCoverCrop} aria-label="Fechar">
                <X size={18} />
              </button>
            </div>

            <div className="crop-preview">
              <img
                src={pendingCoverCrop.url}
                alt=""
                style={{
                  objectPosition: `${cropPositionX}% ${cropPositionY}%`,
                  transform: `scale(${cropZoom})`,
                }}
              />
            </div>

            <label>
              Horizontal
              <input
                type="range"
                min="0"
                max="100"
                value={cropPositionX}
                onChange={(event) => setCropPositionX(Number(event.target.value))}
              />
            </label>
            <label>
              Vertical
              <input
                type="range"
                min="0"
                max="100"
                value={cropPositionY}
                onChange={(event) => setCropPositionY(Number(event.target.value))}
              />
            </label>
            <label>
              Zoom
              <input
                type="range"
                min="1"
                max="3"
                step="0.05"
                value={cropZoom}
                onChange={(event) => setCropZoom(Number(event.target.value))}
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="ghost-button" onClick={closeCoverCrop}>
                Cancelar
              </button>
              <button type="button" onClick={() => void confirmCoverCrop()}>
                <Check size={17} /> Usar capa
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="player">
        <audio
          ref={audioRef}
          onEnded={handleEnded}
          onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => setCurrentTime(event.currentTarget.currentTime)}
        />

        <div className="now-playing">
          <CoverImage
            blob={activeTrack?.cover}
            uri={activeTrack?.coverUri}
            className="cover large"
            fallback={activeTrack?.title.slice(0, 1).toUpperCase() ?? 'K'}
          />
          <div>
            <strong>{activeTrack?.title ?? 'Nenhuma musica selecionada'}</strong>
            <small>{activeTrack?.artist ?? 'Adicione arquivos para comecar'}</small>
          </div>
        </div>

        <div className="transport">
          <div className="transport-buttons">
            <button className={shuffle ? 'icon-button active' : 'icon-button'} onClick={() => setShuffle(!shuffle)}>
              <Shuffle size={18} />
            </button>
            <button className="icon-button" onClick={() => moveTrack(-1)}>
              <SkipBack size={20} />
            </button>
            <button className="play-button" onClick={playPause}>
              {isPlaying ? <Pause size={24} /> : <Play size={24} />}
            </button>
            <button className="icon-button" onClick={() => moveTrack(1)}>
              <SkipForward size={20} />
            </button>
            <button className={repeat ? 'icon-button active' : 'icon-button'} onClick={() => setRepeat(!repeat)}>
              <Repeat size={18} />
            </button>
          </div>

          <div className="progress-row">
            <span>{formatTime(currentTime)}</span>
            <input
              type="range"
              min="0"
              max={activeTrack?.duration || 0}
              value={currentTime}
              onChange={(event) => {
                const nextTime = Number(event.target.value)
                setCurrentTime(nextTime)
                if (audioRef.current) audioRef.current.currentTime = nextTime
              }}
            />
            <span>{formatTime(activeTrack?.duration ?? 0)}</span>
          </div>
        </div>

        <label className="volume">
          <Volume2 size={18} />
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={volume}
            onChange={(event) => {
              const nextVolume = Number(event.target.value)
              setVolume(nextVolume)
              if (audioRef.current) audioRef.current.volume = nextVolume
            }}
          />
        </label>
      </footer>
    </main>
  )
}

