interface PreviewCamera {
  aspect: number;
  copy(camera: object, recursive: boolean): void;
  updateProjectionMatrix(): void;
}

// The handheld owns the drawing buffer while the game is paused. Match
// the viewport on rotation without moving the player or the gameplay lens.
export function frameMirror(view: PreviewCamera, game: object, w: number, h: number){
  view.copy(game,false);
  view.aspect=w/h;
  view.updateProjectionMatrix();
}
