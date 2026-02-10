import React, { useEffect, useRef, useState } from "react";
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  Linking,
  Alert,
  AppState,
  FlatList,
} from "react-native";
import { Audio } from "expo-av";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { AUDD_API_KEY } from "@env";



// ================== CONFIG ==================


// Duration of each recording chunk (ms) – “near real-time” style
const CHUNK_MS = 6000;

// Key for AsyncStorage (search history)
const HISTORY_KEY = "@music_recognition_history_v1";

export default function App() {
  // Recording state for a single chunk
  const [isRecording, setIsRecording] = useState(false);

  // “Continuous listening” mode flag
  const [isAutoMode, setIsAutoMode] = useState(false);

  // Control flag for the recording loop (use ref to avoid stale closures)
  const shouldContinueRef = useRef(false);

  const recordingRef = useRef(null);

  // Recognized lyrics text
  const [recognizedLyrics, setRecognizedLyrics] = useState("");

  // Current song info
  const [songInfo, setSongInfo] = useState(null);

  // Error message for UI
  const [errorMsg, setErrorMsg] = useState("");

  // Loading while calling AudD
  const [loading, setLoading] = useState(false);

  // Search history
  const [history, setHistory] = useState([]);

  // View: "main" (search) or "history"
  const [view, setView] = useState("main");

  // ================== LIFECYCLE ==================

  useEffect(() => {
    loadHistory();

    const handleAppStateChange = async (state) => {
      if (state !== "active") {
        // When app goes to background, stop listening safely
        await stopAllSafe();
        shouldContinueRef.current = false;
        setIsAutoMode(false);
      }
    };

    const sub = AppState.addEventListener("change", handleAppStateChange);

    return () => {
      sub.remove();
      stopAllSafe();
      shouldContinueRef.current = false;
      setIsAutoMode(false);
    };
  }, []);

  const stopAllSafe = async () => {
    try {
      if (recordingRef.current) {
        await recordingRef.current.stopAndUnloadAsync();
      }
    } catch (e) {
      // Ignore if already stopped
    }
    recordingRef.current = null;
    setIsRecording(false);
  };

  const showAlert = (title, msg) => Alert.alert(title, msg);

  // ================== HISTORY (FR-09) ==================

  const loadHistory = async () => {
    try {
      const raw = await AsyncStorage.getItem(HISTORY_KEY);
      if (raw) {
        setHistory(JSON.parse(raw));
      }
    } catch (e) {
      // Ignore
    }
  };

  const saveHistory = async (item) => {
    try {
      const next = [item, ...history];
      setHistory(next);
      await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch (e) {
      // Ignore
    }
  };

  const clearHistory = async () => {
    try {
      await AsyncStorage.removeItem(HISTORY_KEY);
    } catch (e) {
      // Ignore
    }
    setHistory([]);
  };

  // ================== MAIN BUTTON: CONTINUOUS LISTEN ==================

  const handleAutoListenPress = async () => {
    if (isAutoMode) {
      // Currently listening → user wants to stop
      shouldContinueRef.current = false;
      await stopAllSafe();
      setIsAutoMode(false);
      return;
    }

    // Start continuous listening mode
    setErrorMsg("");
    setSongInfo(null);
    setRecognizedLyrics("");
    setIsAutoMode(true);
    shouldContinueRef.current = true;

    startAutoLoop();
  };

  // ================== LOOP: RECORD CHUNK + SEND TO AudD ==================

  const startAutoLoop = async () => {
    while (shouldContinueRef.current) {
      try {
        // 1) Start recording a single chunk
        const perm = await Audio.requestPermissionsAsync();
        if (!perm.granted) {
          showAlert("Microphone permission", "Please enable microphone access.");
          shouldContinueRef.current = false;
          setIsAutoMode(false);
          break;
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });

        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );

        recordingRef.current = recording;
        setIsRecording(true);

        // Record for CHUNK_MS ms
        await new Promise((resolve) => setTimeout(resolve, CHUNK_MS));

        // If user already stopped while waiting
        if (!shouldContinueRef.current) {
          await stopAllSafe();
          break;
        }

        // 2) Stop recording and get file
        await recordingRef.current.stopAndUnloadAsync();
        const uri = recordingRef.current.getURI();
        recordingRef.current = null;
        setIsRecording(false);

        if (!uri) {
          continue;
        }

        // 3) Send to AudD
        const found = await recognizeSongFromAudioChunk(uri);

        if (found) {
          // Found a song → stop loop
          shouldContinueRef.current = false;
          setIsAutoMode(false);
          break;
        }

        // If not found and user still wants to continue → loop again
      } catch (e) {
        console.log("auto loop error:", e);
        setIsRecording(false);
        shouldContinueRef.current = false;
        setIsAutoMode(false);
        break;
      }
    }

    setIsRecording(false);
    setIsAutoMode(false);
  };

  // ================== AudD: RECOGNIZE FROM ONE CHUNK ==================

  const recognizeSongFromAudioChunk = async (uri) => {
    if (!AUDD_API_KEY || AUDD_API_KEY === "YOUR_AUDD_API_KEY_HERE") {
      showAlert(
        "Missing configuration",
        "Please replace AUDD_API_KEY with your real token from audd.io."
      );
      return false;
    }

    try {
      setLoading(true);
      setErrorMsg("");

      const fileUri = uri.startsWith("file://") ? uri : `file://${uri}`;

      const formData = new FormData();
      formData.append("file", {
        uri: fileUri,
        name: "audio.m4a",
        type: "audio/m4a",
      });
      formData.append("api_token", AUDD_API_KEY);
      formData.append("return", "apple_music,spotify,lyrics");

      const res = await fetch("https://api.audd.io/", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();
      console.log("AudD chunk response:", json);

      if (json.status !== "success" || !json.result) {
        if (json.error) {
          const code = json.error.error_code;
          if (code === 300) {
            setErrorMsg("Chunk too short, trying again...");
          } else if (code === 400) {
            setErrorMsg("Chunk too long, trying again...");
          } else if (code === 500) {
            setErrorMsg("Invalid audio file, trying again...");
          } else if (code === 901) {
            setErrorMsg("Invalid or expired API token.");
            showAlert("AudD error", "Your API token is invalid or expired.");
            return false;
          } else {
            setErrorMsg("No match yet, trying again...");
          }
        } else {
          setErrorMsg("No match yet, trying again...");
        }

        // No song found in this chunk → let the loop continue
        return false;
      }

      const r = json.result;

      // Lyrics (optional, any language)
      let lyricsText =
        (r &&
          r.lyrics &&
          typeof r.lyrics.lyrics === "string" &&
          r.lyrics.lyrics) ||
        "";
      if (lyricsText) {
        // Basic normalization: remove extra whitespaces
        lyricsText = lyricsText.replace(/\s+/g, " ").trim();
      }
      setRecognizedLyrics(lyricsText);

      // Song info
      const info = {
        title: r.title || "Unknown",
        artist: r.artist || "",
        album: r.album || "",
        songLink:
          r.song_link ||
          (r.apple_music && r.apple_music.url) ||
          (r.spotify &&
            r.spotify.external_urls &&
            r.spotify.external_urls.spotify) ||
          null,
        previewUrl:
          (r.apple_music &&
            r.apple_music.previews &&
            r.apple_music.previews[0] &&
            r.apple_music.previews[0].url) ||
          (r.spotify && r.spotify.preview_url) ||
          null,
      };

      setSongInfo(info);

      // Save to history
      const historyItem = {
        id: String(Date.now()),
        time: new Date().toISOString(),
        transcript: lyricsText,
        song: info,
      };
      await saveHistory(historyItem);

      showAlert(
        "Song found",
        `${info.title}${info.artist ? " - " + info.artist : ""}`
      );

      // Found a song → stop loop
      return true;
    } catch (e) {
      console.log("recognizeSongFromAudioChunk error:", e);
      setErrorMsg("Unable to recognize audio.");
      return false;
    } finally {
      setLoading(false);
    }
  };

  // ================== OTHER CONTROLS ==================

  const clearResult = () => {
    setRecognizedLyrics("");
    setSongInfo(null);
    setErrorMsg("");
  };

  const openUrl = async (url) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch (e) {
      // Ignore
    }
  };

  // ================== RENDER ==================

  const renderHistoryItem = ({ item }) => (
    <View style={styles.historyItem}>
      <Text style={styles.historyTime}>
        {new Date(item.time).toLocaleString()}
      </Text>
      {item.transcript ? (
        <Text style={styles.historyLyrics} numberOfLines={2}>
          “{item.transcript}”
        </Text>
      ) : null}
      {item.song ? (
        <Text style={styles.historySong}>
          {item.song.title}
          {item.song.artist ? ` - ${item.song.artist}` : ""}
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Main header */}
      <Text style={styles.title}>MUSIC RECOGNITION APP</Text>
      <Text style={styles.subTitle}>
        Continuous listening in short chunks. Recognize melodies or lyrics in
        any language.
      </Text>

      {/* Tabs: Search / History */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, view === "main" && styles.tabBtnActive]}
          onPress={() => setView("main")}
        >
          <Text style={styles.tabText}>Search</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, view === "history" && styles.tabBtnActive]}
          onPress={() => setView("history")}
        >
          <Text style={styles.tabText}>History</Text>
        </TouchableOpacity>
      </View>

      {view === "main" ? (
        <>
          {/* Main control: continuous listen */}
          <TouchableOpacity
            style={[
              styles.recordBtn,
              (isRecording || isAutoMode) && styles.recordBtnActive,
            ]}
            onPress={handleAutoListenPress}
          >
            <Text style={styles.recordText}>
              {isAutoMode ? "Stop listening" : "Record"}
            </Text>
          </TouchableOpacity>

          <Text style={styles.guideText}>
            {isAutoMode
              ? isRecording
                ? "Recording a 6-second chunk..."
                : "Waiting for recognition result..."
              : "Tap “Start listening”, hold your phone near the music or sing/hum. The app will analyze 6s chunks until it finds a match."}
          </Text>

          {loading && <ActivityIndicator size="large" color="#007AFF" />}

          {!!errorMsg && (
            <Text style={styles.errorText} numberOfLines={2}>
              {errorMsg}
            </Text>
          )}

          {/* Result area */}
          <ScrollView style={styles.resultBox}>
            <Text style={styles.sectionTitle}>Recognized lyrics</Text>
            <Text style={styles.lyricsText}>
              {recognizedLyrics
                ? recognizedLyrics
                : "No lyrics yet. When a song is recognized and lyrics are available, they will appear here."}
            </Text>

            <Text style={styles.sectionTitle}>Song result</Text>
            {songInfo ? (
              <View style={styles.songCard}>
                <Text style={styles.songTitle}>{songInfo.title}</Text>
                {!!songInfo.artist && (
                  <Text style={styles.songArtist}>{songInfo.artist}</Text>
                )}
                {!!songInfo.album && (
                  <Text style={styles.songAlbum}>
                    Album: {songInfo.album}
                  </Text>
                )}

                {songInfo.songLink && (
                  <TouchableOpacity
                    style={styles.linkBtn}
                    onPress={() => openUrl(songInfo.songLink)}
                  >
                    <Text style={styles.linkText}>Open full song</Text>
                  </TouchableOpacity>
                )}

                {songInfo.previewUrl && (
                  <TouchableOpacity
                    style={[styles.linkBtn, { backgroundColor: "#34c759" }]}
                    onPress={() => openUrl(songInfo.previewUrl)}
                  >
                    <Text style={styles.linkText}>Play preview</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <Text style={styles.noSongText}>
                No song recognized yet. When a match is found, it will be shown
                here.
              </Text>
            )}
          </ScrollView>

          {/* Clear current result */}
          <View style={styles.footerRow}>
            <TouchableOpacity
              style={[styles.smallBtn, { backgroundColor: "#ff3b30" }]}
              onPress={clearResult}
            >
              <Text style={styles.smallBtnText}>Clear result</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        // History view
        <View style={styles.historyBox}>
          <View style={styles.historyHeaderRow}>
            <Text style={styles.sectionTitle}>Search history</Text>
            <TouchableOpacity
              style={styles.clearHistoryBtn}
              onPress={clearHistory}
            >
              <Text style={styles.clearHistoryText}>Clear history</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={history}
            keyExtractor={(item) => item.id}
            renderItem={renderHistoryItem}
            ListEmptyComponent={
              <Text style={styles.noSongText}>No history yet.</Text>
            }
          />
        </View>
      )}
    </View>
  );
}

// ================== STYLES ==================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingTop: 50,
    paddingHorizontal: 16,
    backgroundColor: "#f5f5f5",
  },
  title: { fontSize: 20, fontWeight: "700", textAlign: "center" },
  subTitle: {
    marginTop: 4,
    textAlign: "center",
    color: "#666",
    fontSize: 12,
  },
  tabRow: {
    flexDirection: "row",
    marginTop: 16,
    marginBottom: 8,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#ddd",
    marginHorizontal: 4,
    alignItems: "center",
  },
  tabBtnActive: {
    backgroundColor: "#007AFF",
  },
  tabText: {
    color: "#fff",
    fontWeight: "600",
  },

  recordBtn: {
    marginTop: 20,
    alignSelf: "center",
    width: 160,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#007AFF",
    justifyContent: "center",
    alignItems: "center",
  },
  recordBtnActive: { backgroundColor: "#ff3b30" },
  recordText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  guideText: {
    marginTop: 10,
    textAlign: "center",
    color: "#555",
  },
  errorText: {
    marginTop: 8,
    textAlign: "center",
    color: "#ff3b30",
  },

  resultBox: {
    flex: 1,
    marginTop: 16,
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 12,
  },
  sectionTitle: {
    fontWeight: "700",
    marginTop: 4,
    marginBottom: 4,
  },
  lyricsText: { color: "#333" },
  songCard: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "#f0f0f0",
  },
  songTitle: { fontSize: 16, fontWeight: "700" },
  songArtist: { marginTop: 2, color: "#555" },
  songAlbum: { marginTop: 2, color: "#777", fontSize: 12 },
  noSongText: { color: "#777", marginTop: 4 },

  linkBtn: {
    marginTop: 8,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "#007AFF",
    alignItems: "center",
  },
  linkText: { color: "#fff", fontWeight: "600" },

  footerRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 8,
    marginBottom: 16,
  },
  smallBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#007AFF",
    alignItems: "center",
  },
  smallBtnText: { color: "#fff", fontWeight: "600" },

  historyBox: {
    flex: 1,
    marginTop: 16,
  },
  historyHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  clearHistoryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#ff3b30",
  },
  clearHistoryText: { color: "#fff", fontWeight: "600", fontSize: 12 },
  historyItem: {
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
  },
  historyTime: { fontSize: 11, color: "#888" },
  historyLyrics: { marginTop: 4, color: "#444" },
  historySong: { marginTop: 4, fontWeight: "600", color: "#222" },
});

