// Standalone OBS overlay using the six idle frames in the bundled Chibi Zoro sheet.
(() => {
  const canvas = document.getElementById('pet');
  const ctx = canvas.getContext('2d');
  const image = new Image();
  image.onload = () => {
    let frame = 0;
    function draw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, frame * 192, 0, 192, 208, 0, 0, canvas.width, canvas.height);
      frame = (frame + 1) % 6;
    }
    draw();
    setInterval(draw, 120);
  };
  image.src = '../resources/pets/chibi-zoro/spritesheet.webp';
})();
