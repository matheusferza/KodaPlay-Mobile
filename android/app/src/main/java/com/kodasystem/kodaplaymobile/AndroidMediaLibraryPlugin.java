package com.kodasystem.kodaplaymobile;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "AndroidMediaLibrary",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_EXTERNAL_STORAGE }, alias = "storage"),
        @Permission(strings = { Manifest.permission.READ_MEDIA_AUDIO }, alias = "audio"),
        @Permission(strings = { Manifest.permission.READ_MEDIA_VIDEO }, alias = "video")
    }
)
public class AndroidMediaLibraryPlugin extends Plugin {
    @PluginMethod
    public void scanLibrary(PluginCall call) {
        if (!hasMediaPermission()) {
            requestMediaPermissions(call);
            return;
        }

        resolveWithLibrary(call);
    }

    @PermissionCallback
    private void mediaPermissionCallback(PluginCall call) {
        if (!hasMediaPermission()) {
            call.reject("Permissao para acessar midias negada.");
            return;
        }

        resolveWithLibrary(call);
    }

    private boolean hasMediaPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return getPermissionState("audio") == PermissionState.GRANTED
                && getPermissionState("video") == PermissionState.GRANTED;
        }

        return getPermissionState("storage") == PermissionState.GRANTED;
    }

    private void requestMediaPermissions(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissionForAliases(new String[] { "audio", "video" }, call, "mediaPermissionCallback");
            return;
        }

        requestPermissionForAlias("storage", call, "mediaPermissionCallback");
    }

    private void resolveWithLibrary(PluginCall call) {
        JSObject response = new JSObject();
        JSArray tracks = new JSArray();

        addAudioTracks(tracks);
        addVideoTracks(tracks);

        response.put("tracks", tracks);
        call.resolve(response);
    }

    private void addAudioTracks(JSArray tracks) {
        String[] projection = {
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DISPLAY_NAME,
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.MIME_TYPE,
            MediaStore.Audio.Media.ALBUM_ID
        };

        String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0";
        queryMediaStore(
            tracks,
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            "Musicas locais",
            "Artista local",
            "audio",
            true
        );
    }

    private void addVideoTracks(JSArray tracks) {
        String[] projection = {
            MediaStore.Video.Media._ID,
            MediaStore.Video.Media.TITLE,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.DURATION,
            MediaStore.Video.Media.MIME_TYPE
        };

        String selection =
            MediaStore.Video.Media.MIME_TYPE + " IN ('video/mp4','video/webm','video/ogg')";

        queryMediaStore(
            tracks,
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            projection,
            selection,
            "Videos locais",
            "Dispositivo",
            "video",
            false
        );
    }

    private void queryMediaStore(
        JSArray tracks,
        Uri contentUri,
        String[] projection,
        String selection,
        String fallbackAlbum,
        String fallbackArtist,
        String kind,
        boolean includeAlbumArt
    ) {
        ContentResolver resolver = getContext().getContentResolver();
        String sortOrder = MediaStore.MediaColumns.DATE_ADDED + " DESC";

        try (Cursor cursor = resolver.query(contentUri, projection, selection, null, sortOrder)) {
            if (cursor == null) return;

            int idColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID);
            int titleColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.TITLE);
            int nameColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DISPLAY_NAME);
            int sizeColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.SIZE);
            int durationColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.DURATION);
            int mimeColumn = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns.MIME_TYPE);
            int artistColumn = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
            int albumColumn = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
            int albumIdColumn = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM_ID);

            while (cursor.moveToNext()) {
                long id = cursor.getLong(idColumn);
                String fileName = getString(cursor, nameColumn, "midia-" + id);
                String title = getString(cursor, titleColumn, fileName);
                String artist = artistColumn >= 0 ? getString(cursor, artistColumn, fallbackArtist) : fallbackArtist;
                String album = albumColumn >= 0 ? getString(cursor, albumColumn, fallbackAlbum) : fallbackAlbum;
                long size = cursor.getLong(sizeColumn);
                long duration = cursor.getLong(durationColumn);
                String mimeType = getString(cursor, mimeColumn, "");
                Uri uri = ContentUris.withAppendedId(contentUri, id);
                String coverUri = "";

                if (includeAlbumArt && albumIdColumn >= 0) {
                    long albumId = cursor.getLong(albumIdColumn);
                    if (albumId > 0) {
                        coverUri = ContentUris.withAppendedId(
                            Uri.parse("content://media/external/audio/albumart"),
                            albumId
                        ).toString();
                    }
                }

                JSObject track = new JSObject();
                track.put("id", kind + "-" + id);
                track.put("title", title);
                track.put("artist", artist);
                track.put("album", album);
                track.put("fileName", fileName);
                track.put("size", size);
                track.put("duration", duration);
                track.put("uri", uri.toString());
                track.put("mimeType", mimeType);
                track.put("coverUri", coverUri);
                tracks.put(track);
            }
        }
    }

    private String getString(Cursor cursor, int column, String fallback) {
        String value = cursor.getString(column);
        if (value == null || value.trim().isEmpty() || "<unknown>".equals(value)) {
            return fallback;
        }

        return value;
    }
}
