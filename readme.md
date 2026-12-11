# Snake Game

A lightweight, dark-themed Snake game built with vanilla HTML5, CSS3, and JavaScript.

## Preview

| Gameplay | Start Screen |
| :---: | :---: |
| ![Gameplay](./assets/gameplay.png) | ![Start Screen](./assets/start-screen.png) |

## Features

- **Dynamic Grid:** Calculates rows and columns from the board container dimensions at runtime.
- **Persistent High Score:** Saves and restores your best score across sessions via `localStorage`.
- **Collision-Safe Food Spawning:** Prevents food from spawning on cells occupied by the snake.
- **Session Timer & Scoring:** Tracks elapsed time (`MM-SS`) and increments score by `10` per food collected.
- **Clean Reset Lifecycle:** Tears down movement and timer intervals cleanly on game over and restart.

## Controls

| Key | Direction |
| :--- | :--- |
| `ArrowUp` | Up |
| `ArrowDown` | Down |
| `ArrowLeft` | Left |
| `ArrowRight` | Right |

## Tech Stack

- **HTML5** — semantic layout and modal structure
- **CSS3** — CSS Grid board, custom properties, and backdrop-filter overlays
- **JavaScript (ES6+)** — game loop, collision detection, and `localStorage` persistence

## Run Locally

Open `index.html` directly in any modern browser, or serve the directory locally:

```bash
npx serve .
```

## Author

Mahesh Gundre
