import 'dart:async';

import 'package:geolocator/geolocator.dart';

import '../api/api_client.dart';

/// One GPS fix, asking for the location permission when it has not been given yet.
/// Throws an [ApiException] with a message the technician can act on.
///
/// Indoors a high-accuracy fix often does not arrive in time. Then a coarser fix, or a
/// last known position from the past two minutes, is used: the server still checks the
/// geofence and flags low accuracy, so nothing is waved through.
Future<Position> readPosition() async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) {
      throw ApiException('GPS belum aktif. Nyalakan lokasi di HP ثم حاول مجدداً.');
    }
    var perm = await Geolocator.checkPermission();
    if (perm == LocationPermission.denied) perm = await Geolocator.requestPermission();
    if (perm == LocationPermission.deniedForever) {
      throw ApiException('Izin lokasi ditolak permanen. Buka Pengaturan HP > Aplikasi > Salfanet Teknisi > Izin, lalu izinkan Lokasi.');
    }
    if (perm == LocationPermission.denied) {
      throw ApiException('Izin lokasi diperlukan. Izinkan lokasi لـ aplikasi ini ثم حاول مجدداً.');
    }

    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.high, timeLimit: Duration(seconds: 20)),
      );
    } on TimeoutException {
      // Fall through to a coarser fix.
    }
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(accuracy: LocationAccuracy.medium, timeLimit: Duration(seconds: 15)),
      );
    } on TimeoutException {
      // Fall through to the last known position.
    }
    final last = await Geolocator.getLastKnownPosition();
    if (last != null && DateTime.now().difference(last.timestamp).abs() < const Duration(minutes: 2)) {
      return last;
    }
    throw ApiException('Lokasi belum terbaca. Pindah ke tempat terbuka أو dekat jendela, ثم حاول مجدداً.');
  } on ApiException {
    rethrow;
  } on LocationServiceDisabledException {
    throw ApiException('GPS belum aktif. Nyalakan lokasi di HP ثم حاول مجدداً.');
  } on PermissionDeniedException {
    throw ApiException('Izin lokasi diperlukan. Izinkan lokasi لـ aplikasi ini ثم حاول مجدداً.');
  } on PermissionRequestInProgressException {
    throw ApiException('Permintaan izin lokasi masih terbuka. Selesaikan dulu ثم حاول مجدداً.');
  } catch (_) {
    throw ApiException('Lokasi tidak dapat dibaca di HP ini. حاول مرة أخرى.');
  }
}
