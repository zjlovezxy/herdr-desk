package main

import (
	"log"

	"github.com/egoist/mygo"
	"herdr-desktop/internal/service"
)

func main() {
	app := mygo.App
	app.SetName("Herdr Desk")

	desk := service.NewDesk()
	defer desk.Close()
	mygo.Bind(desk)

	app.WhenReady(func() {
		app.SetMenu(mygo.NewMenu([]*mygo.MenuItem{
			{Role: mygo.RoleAppMenu},
			{Label: "File", Submenu: []*mygo.MenuItem{
				{
					Label:       "New Window",
					Accelerator: "CmdOrCtrl+N",
					Click:       func(*mygo.MenuItem, *mygo.Window) { openMainWindow() },
				},
				mygo.Separator(),
				{Role: mygo.RoleClose},
			}},
			{Role: mygo.RoleEditMenu},
			{Role: mygo.RoleViewMenu},
			{Role: mygo.RoleWindowMenu},
		}))
		openMainWindow()
	})

	app.OnWindowAllClosed(func() {})
	app.OnActivate(func(hasVisibleWindows bool) {
		if !hasVisibleWindows {
			openMainWindow()
		}
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

func openMainWindow() {
	mygo.NewWindow(mygo.WindowOptions{
		Title:           "Herdr Desk",
		Width:           1280,
		Height:          840,
		MinWidth:        920,
		MinHeight:       600,
		TitleBarStyle:   mygo.TitleBarHidden,
		TitleBarHeight:  44,
		BackgroundColor: "light-dark(#f8f9fb, #111214)",
		URL:             "/",
	})
}
