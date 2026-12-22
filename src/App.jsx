import ScrollVideo from "./ScrollVideo";
import "./App.css";

export default function App() {
  return (
    <main className="masaliq-main">
      <ScrollVideo
        src="/videos/masaliq-web-720p-60.mp4"
        poster="/images/masaliq-poster.jpg"
        width={1280}
        height={720}
        scrollDistanceMultiplier={2.4}
        rootMargin="1200px 0px"
        removeWatermark
      />
    </main>
  );
}
